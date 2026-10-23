import type { Attendee } from "@prisma/client";
import { fromJson } from "./serialize";

// AI helpers for the relationship-memory layer (see MEMORY-LAYER-SPEC.md).
// All calls go to Groq with the existing GROQ_API_KEY.
// Everything degrades gracefully to null/empty when the key is absent, so the
// layer still works (just without the AI polish) — same posture as the rest
// of the app.

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
// Groq retires models on their own schedule, and when they do, every call
// starts returning 404 model_not_found while the key stays perfectly valid.
// That is exactly how this broke in September 2026: llama-3.3-70b-versatile
// was decommissioned and every AI feature in the app went quiet at once.
// Overridable with GROQ_MODEL so the next retirement is an env var, not a
// deploy.
const MODEL = () => process.env.GROQ_MODEL || "openai/gpt-oss-120b";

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

/**
 * Strip markdown from model output.
 *
 * Every AI result in this app renders as plain text (whitespace-pre-wrap), so
 * a model that helpfully bolds its headings produces literal `**asterisks**`
 * on screen. Asking it not to in the prompt helps but is not reliable:
 * instruction-tuned models reach for markdown by reflex. So the prompt asks
 * and this enforces.
 *
 * Also normalizes the non-breaking hyphen (U+2011) these models like to emit
 * in words like "follow-up", which copies badly out of the page and into a
 * LinkedIn message.
 */
export function toPlainText(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1") // **bold**
    .replace(/(^|\s)\*([^*\n]+)\*/g, "$1$2") // *italic*, not bullet stars
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*#{1,6}\s+/gm, "") // # headings
    .replace(/^\s*\*\s+/gm, "- ") // asterisk bullets become dashes
    .replace(/\u2011/g, "-") // non-breaking hyphen
    .replace(/\n{3,}/g, "\n\n")
    .trim();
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
    if (!res.ok) {
      // Logged, because a silent null here is indistinguishable from "the AI
      // had nothing to say" and that is how a dead model went unnoticed.
      console.error("[relationshipAI] groqText HTTP", res.status, MODEL());
      return null;
    }
    const data = await res.json();
    const raw = (data.choices?.[0]?.message?.content ?? "").trim();
    return raw ? toPlainText(raw) : null;
  } catch (e) {
    console.error("[relationshipAI] groqText error:", e instanceof Error ? e.message : e);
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

/** Format a date as "2026-06-20 (25 days ago)" so models can reason about elapsed time. */
export function datedLabel(d: Date): string {
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  const iso = d.toISOString().slice(0, 10);
  return days <= 0 ? `${iso} (today)` : days === 1 ? `${iso} (yesterday)` : `${iso} (${days} days ago)`;
}

/** On-demand memory refresher / conversation opener from the whole history. Notes arrive date-labeled. */
export async function recallSummary(
  owner: Attendee,
  contactName: string,
  company: string | null,
  role: string | null,
  datedNotes: string[]
): Promise<string | null> {
  const today = new Date().toISOString().slice(0, 10);
  const system =
    "You write a short memory-refresher so the app owner can pick up a relationship next time they see this person. " +
    "2-4 sentences: who they are, what was discussed and when (each note is dated; use the elapsed time, e.g. 'you talked 25 days ago'), any open commitments, and one specific conversation opener for next time. " +
    "Use only the provided notes; do not invent. Write directly to the owner ('you').";
  const user = `Today is ${today}. Owner goals: ${ownerGoals(owner) || "(not provided)"}\nPerson: ${contactName}${company ? `, ${company}` : ""}${role ? ` (${role})` : ""}\nDated notes (oldest first):\n${datedNotes.map((n, i) => `${i + 1}. ${n}`).join("\n")}`;
  return groqText(system, user, 0.4);
}

/**
 * Organized full report on a person: everything the owner has on them (bio /
 * LinkedIn-PDF text, dated notes, commitments, follow-up status) assembled
 * into one structured plain-text document.
 */
export async function fullReport(
  owner: Attendee,
  contact: { name: string; company: string | null; roleLabel: string | null; eventName: string; bio: string | null },
  datedNotes: string[],
  followUps: { reason: string; status: string; dueAt: Date | null }[]
): Promise<string | null> {
  const today = new Date().toISOString().slice(0, 10);
  const system =
    "You assemble everything the app owner knows about a person they met at a conference into ONE organized plain-text report. " +
    "Use these section headings exactly, each on its own line, skipping any section with nothing to say: " +
    "WHO THEY ARE / BACKGROUND / WHAT YOU'VE DISCUSSED / COMMITMENTS & OPEN LOOPS / SUGGESTED NEXT STEP. " +
    "Under WHAT YOU'VE DISCUSSED, reference dates and elapsed time (notes are dated). Under SUGGESTED NEXT STEP, be concrete and consider how long it's been. " +
    "Short lines and dashes for lists. Use only the provided information; never invent. No markdown symbols other than dashes.";
  const user = [
    `Today is ${today}.`,
    `Owner goals: ${ownerGoals(owner) || "(not provided)"}`,
    `Person: ${contact.name}${contact.company ? `, ${contact.company}` : ""}${contact.roleLabel ? ` (${contact.roleLabel})` : ""}${contact.eventName ? `, met at ${contact.eventName}` : ""}`,
    contact.bio ? `Background text the owner saved (may be from a LinkedIn PDF):\n${contact.bio.slice(0, 20000)}` : "",
    datedNotes.length > 0 ? `Dated notes (oldest first):\n${datedNotes.map((n, i) => `${i + 1}. ${n}`).join("\n")}` : "No conversation notes yet.",
    followUps.length > 0
      ? `Follow-ups: ${followUps.map((f) => `"${f.reason}" [${f.status}${f.dueAt ? `, due ${f.dueAt.toISOString().slice(0, 10)}` : ""}]`).join("; ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return groqText(system, user, 0.3);
}

/** Per-contact chatbot: answer the owner's question from their saved data only. */
export async function chatAboutContact(
  owner: Attendee,
  contactContext: string,
  messages: { role: "user" | "assistant"; content: string }[]
): Promise<string | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  const today = new Date().toISOString().slice(0, 10);
  const system =
    `You answer the app owner's questions about a person they met at a conference, using ONLY the saved information below. ` +
    `Today is ${today}; notes are dated, so reason about elapsed time when asked (e.g. "you met 25 days ago"). ` +
    `If the answer isn't in the saved information, say you don't have that in the notes. Be concise and direct.\n\n` +
    `SAVED INFORMATION:\n${contactContext}\n\nOwner's goals (for advice questions): ${ownerGoals(owner) || "(not provided)"}`;
  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL(),
        messages: [{ role: "system", content: system }, ...messages.slice(-12)],
        temperature: 0.3,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data.choices?.[0]?.message?.content ?? "").trim() || null;
  } catch {
    return null;
  }
}

export type PrepHistoryItem = { kind: string; text: string; at: Date };

/**
 * Talking points before meeting (or re-meeting) someone.
 *
 * Two sources, and the second one is what makes this useful the second time
 * around: the background text the owner supplied (pasted, or extracted from a
 * LinkedIn PDF they exported, never scraped), plus what has actually already
 * been said between them. Suggesting an opener they already used last month,
 * or ignoring a commitment one of them made, is worse than suggesting
 * nothing. Dates are spelled out so the model can reason about recency and
 * about promises that have come due.
 */
export async function prepForContact(
  owner: Attendee,
  contactName: string,
  bio: string,
  history: PrepHistoryItem[]
): Promise<string | null> {
  const system =
    "The app owner wants to prepare to meet this person at a conference. You get the owner's goals, background on the person, " +
    "and the history of their previous conversations. Suggest 3-4 specific talking points and smart questions that connect the " +
    "owner's goals to this person's background. " +
    "If there is previous-conversation history, build on it: follow up on what they already discussed, reference commitments either " +
    "side made, and never suggest an opener that repeats something already covered. Note explicitly when something was promised and " +
    "looks overdue. Use only the information given; invent nothing. " +
    // These two rules are about the moment of use. This is read on a phone,
    // standing up, seconds before speaking: a 60-word question cannot be said
    // out loud and will not be used.
    "Each point is one line: a short label, then a question of at most 25 words that the owner could actually say out loud. " +
    "Do not stack three sub-questions into one sentence. " +
    "Plain text only. No markdown, no asterisks, no bold, no headings. Start each line with '- '.";

  const historyBlock =
    history.length > 0
      ? history.map((h) => `- ${datedLabel(h.at)} [${h.kind}] ${h.text}`).join("\n")
      : "(no previous conversations recorded)";

  const user = [
    `Owner goals: ${ownerGoals(owner) || "(not provided)"}`,
    `Person: ${contactName}`,
    `Background on them (pasted by the owner or from a LinkedIn PDF they exported):\n${bio || "(none provided)"}`,
    `Previous conversations, oldest first:\n${historyBlock}`,
  ].join("\n\n");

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
  return groqJson(system, text.slice(0, 20000));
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
