import type { Attendee } from "@prisma/client";
import { fromJson } from "./serialize";

// AI helpers for the relationship-memory layer (see MEMORY-LAYER-SPEC.md).
// All calls go to Groq (llama-3.3-70b) with the existing GROQ_API_KEY.
// Everything degrades gracefully to null/empty when the key is absent, so the
// layer still works (just without the AI polish) — same posture as the rest
// of the app.

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = () => process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

// We ask for JSON in the prompt and extract it ourselves rather than using
// Groq's strict `response_format: json_object`, which returns HTTP 400
// (json_validate_failed) on nested structures like our follow-up object.
function extractJson<T>(text: string): T | null {
  const fenced = text.replace(/```(?:json)?/gi, "");
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(fenced.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

async function groqJson<T>(system: string, user: string): Promise<T | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL(),
        messages: [
          { role: "system", content: `${system}\nRespond with only a single valid JSON object and nothing else. Every string value must be wrapped in double quotes.` },
          { role: "user", content: user },
        ],
        temperature: 0,
      }),
    });
    if (!res.ok) {
      console.error("[relationshipAI] groqJson HTTP", res.status);
      return null;
    }
    const data = await res.json();
    // Note content is never logged (privacy); only that a parse failed.
    return extractJson<T>(data.choices?.[0]?.message?.content ?? "");
  } catch (e) {
    console.error("[relationshipAI] groqJson error:", e instanceof Error ? e.message : e);
    return null;
  }
}

async function groqText(system: string, user: string, temperature = 0.4): Promise<string | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL(),
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data.choices?.[0]?.message?.content ?? "").trim() || null;
  } catch {
    return null;
  }
}

function ownerGoals(owner: Attendee): string {
  const goals = fromJson(owner.goals).join(", ");
  const skills = fromJson(owner.skillsToHighlight ?? "[]").join(", ");
  return [
    goals && `Goals: ${goals}`,
    skills && `Their skills: ${skills}`,
    owner.freeTextGoal && `In their words: ${owner.freeTextGoal}`,
  ]
    .filter(Boolean)
    .join(". ");
}

export type StructuredNote = {
  summary: string;
  topics: string[];
  commitments: string[];
  suggestedFollowUp: { when: string; dueAt: string | null; channel: string; draftMessage: string } | null;
};

/** Turn a raw note/transcript into structured memory + a follow-up suggestion. */
export async function structureNote(
  owner: Attendee,
  contactName: string,
  rawText: string
): Promise<StructuredNote | null> {
  const today = new Date().toISOString().slice(0, 10);
  const system =
    "You process a networking note the app owner wrote about someone they just met at a conference. " +
    "Extract ONLY what is stated or clearly implied; never invent facts. " +
    "commitments = things either person promised (e.g. 'she will intro you to her manager', 'you will email in September'). " +
    "suggestedFollowUp.when = short human phrase like 'in early September'; dueAt = ISO date YYYY-MM-DD if one can be inferred, else null; channel = one of email/linkedin/in-person/other; draftMessage = a 1-2 sentence draft the owner could send. Use null for suggestedFollowUp if no follow-up is warranted. " +
    'Respond in exactly this shape: {"summary":"one sentence","topics":["t1","t2"],"commitments":["c1"],"suggestedFollowUp":{"when":"in September","dueAt":"2026-09-01","channel":"email","draftMessage":"..."}}';
  const user = `Today is ${today}. Owner context: ${ownerGoals(owner) || "(not provided)"}\nPerson: ${contactName}\nNote: ${rawText}`;
  return groqJson<StructuredNote>(system, user);
}

/** On-demand memory refresher / conversation opener from the whole history. */
export async function recallSummary(
  owner: Attendee,
  contactName: string,
  company: string | null,
  role: string | null,
  notes: string[]
): Promise<string | null> {
  const system =
    "You write a short memory-refresher so the app owner can pick up a relationship next time they see this person. " +
    "2-4 sentences: who they are, what was discussed, any open commitments, and one specific conversation opener for next time. " +
    "Use only the provided notes; do not invent. Write directly to the owner ('you').";
  const user = `Owner goals: ${ownerGoals(owner) || "(not provided)"}\nPerson: ${contactName}${company ? `, ${company}` : ""}${role ? ` (${role})` : ""}\nNotes (oldest first):\n${notes.map((n, i) => `${i + 1}. ${n}`).join("\n")}`;
  return groqText(system, user, 0.4);
}

/** Talking points before meeting someone, from a bio the user pastes (never scraped). */
export async function prepFromBio(owner: Attendee, contactName: string, bio: string): Promise<string | null> {
  const system =
    "The app owner wants to prepare to meet this person at a conference. Given a bio the owner pasted and the owner's own goals, " +
    "suggest 3-4 specific talking points and smart questions that connect the owner's goals to this person's background. " +
    "Be concrete; use only the bio. Format as short bullet lines.";
  const user = `Owner goals: ${ownerGoals(owner) || "(not provided)"}\nPerson: ${contactName}\nBio the owner pasted:\n${bio}`;
  return groqText(system, user, 0.5);
}

/** Natural-language search over the owner's own contacts. Returns matching contact ids. */
export async function searchContacts(
  query: string,
  contacts: { id: string; blob: string }[]
): Promise<string[] | null> {
  if (contacts.length === 0) return [];
  const system =
    "You search the owner's private networking notes. Given a natural-language query and a list of people (each with an id and a text blob of facts/notes/follow-up status), " +
    "return JSON { ids: string[] } listing ONLY the ids that genuinely match the query, most relevant first. Handle both topical queries ('interested in healthcare AI') and status queries ('people I met but didn't follow up', 'who told me to apply in September').";
  const user = `Query: ${query}\n\nPeople:\n${contacts.map((c) => `[${c.id}] ${c.blob}`).join("\n")}`;
  const out = await groqJson<{ ids: string[] }>(system, user);
  return out?.ids ?? null;
}

/** Map a resume / LinkedIn-PDF text into questionnaire fields the owner can review. */
export async function profileFromResume(
  text: string
): Promise<{ topicsOfInterest: string[]; skillsToHighlight: string[]; freeTextGoal: string } | null> {
  const system =
    "Extract a professional profile from the pasted resume/LinkedIn text. Use only what's present. " +
    'Respond in exactly this shape: {"topicsOfInterest":["area1","area2"],"skillsToHighlight":["skill1","skill2"],"freeTextGoal":"one or two sentences summarizing their focus and what they likely want, in first person"}. ' +
    "topicsOfInterest = broad areas (e.g. machine learning, security); skillsToHighlight = concrete skills/tools; keep each list under 12 items.";
  return groqJson(system, text.slice(0, 6000));
}

/** Short narrative for the per-event summary. */
export async function eventNarrative(
  eventName: string,
  roleCounts: Record<string, number>,
  notFollowedUp: number,
  topThemes: string[]
): Promise<string | null> {
  const system =
    "You write a 2-3 sentence debrief for someone working a conference, helping them decide how to spend the rest of their time. Be practical and specific. No fluff.";
  const user = `Event: ${eventName}\nPeople met by role: ${JSON.stringify(roleCounts)}\nNot yet followed up: ${notFollowedUp}\nRecurring themes: ${topThemes.join(", ") || "(none yet)"}`;
  return groqText(system, user, 0.5);
}
