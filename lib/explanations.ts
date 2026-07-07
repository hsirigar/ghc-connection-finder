import type { Attendee, Company, Session, Speaker } from "@prisma/client";
import { fromJson } from "./serialize";

// Explanation generation (spec §4 step 3, §9). Default is templated text
// assembled from tag overlap — deterministic and $0, which the spec explicitly
// blesses for the simpler explanation types. If GROQ_API_KEY is set, the top
// candidates get their explanation rewritten by Groq's llama-3.1-8b-instant
// (free tier: 14,400 req/day — far above this project's needs; a few thousand
// generations/event stays $0). Chosen over OpenAI/Anthropic small models
// because the free tier removes cost entirely and the task (2-sentence blurbs)
// doesn't need a stronger model.

const norm = (t: string) => t.trim().toLowerCase();

function overlap(a: string[], b: string[]): string[] {
  const setB = new Set(b.map(norm));
  return a.filter((t) => setB.has(norm(t)));
}

function listOut(items: string[], max = 3): string {
  const xs = items.slice(0, max);
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

function attendeeTags(a: Attendee): string[] {
  return [...fromJson(a.topicsOfInterest), ...fromJson(a.skillsToHighlight ?? "[]")];
}

export function sessionWhy(a: Attendee, s: Session): string {
  const shared = overlap(fromJson(s.topics), attendeeTags(a));
  if (shared.length > 0)
    return `This ${s.sessionType} covers ${listOut(shared)}, which lines up directly with your stated interests.`;
  if (s.track) return `Its "${s.track}" track content is close to what you said you want out of GHC.`;
  return `The session abstract is a strong content match for what you said you're hoping to get out of GHC.`;
}

export function speakerWhy(a: Attendee, sp: Speaker & { sessions: Session[] }): string {
  const allTopics = sp.sessions.flatMap((s) => fromJson(s.topics));
  const shared = overlap(allTopics, attendeeTags(a));
  const who = [sp.title, sp.company].filter(Boolean).join(" at ");
  const intro = who ? `${sp.name} (${who})` : sp.name;
  if (shared.length > 0) return `${intro} works on ${listOut(shared)} — squarely in your area of interest.`;
  return `${intro}'s overall expertise profile is one of the closest to your goals in this year's lineup.`;
}

export function personWhy(a: Attendee, b: Attendee): { why: string; icebreaker: string } {
  const sharedTopics = overlap(fromJson(b.topicsOfInterest), fromJson(a.topicsOfInterest));
  const sharedGoals = overlap(fromJson(b.goals), fromJson(a.goals));
  const whyParts: string[] = [];
  if (sharedTopics.length > 0) whyParts.push(`you're both into ${listOut(sharedTopics)}`);
  if (sharedGoals.length > 0) whyParts.push(`you're both here for ${listOut(sharedGoals.map((g) => g.replace("_", " ")))}`);
  const why = whyParts.length > 0 ? `Worth meeting — ${whyParts.join(", and ")}.` : `Their stated goals for GHC read a lot like yours.`;
  const icebreaker =
    sharedTopics.length > 0
      ? `"I saw you're also interested in ${sharedTopics[0]} — what are you hoping to see on that at GHC this year?"`
      : `"What's the one thing you're hoping to get out of GHC this year?"`;
  return { why, icebreaker };
}

/** Gap-analysis prep blurb (spec §4): what to highlight vs. what to brush up on. */
export function companyPrep(a: Attendee, c: Company): { why: string; prepBlurb: string } {
  const skillsSought = fromJson(c.skillsSought);
  const focusAreas = fromJson(c.focusAreas);
  const mySkills = fromJson(a.skillsToHighlight ?? "[]");
  const myTags = attendeeTags(a);

  const have = overlap(skillsSought, mySkills);
  const missing = skillsSought.filter((s) => !have.some((h) => norm(h) === norm(s)));
  const sharedFocus = overlap(focusAreas, myTags);

  const why =
    sharedFocus.length > 0
      ? `${c.name} works in ${listOut(sharedFocus)}, matching your interests${fromJson(c.rolesHiring).length ? `, and is hiring for ${listOut(fromJson(c.rolesHiring), 2)}` : ""}.`
      : `${c.name}'s open roles are a strong fit for the profile you described.`;

  const prepParts: string[] = [];
  if (have.length > 0) prepParts.push(`Lead with your ${listOut(have)} experience — they're explicitly looking for it.`);
  if (missing.length > 0) prepParts.push(`Before the booth, skim the basics of ${listOut(missing, 2)} so you can speak to it.`);
  if (c.prepNotes) prepParts.push(c.prepNotes);
  if (prepParts.length === 0) prepParts.push(`Read their careers page and come with one specific question about the team's work.`);
  return { why, prepBlurb: prepParts.join(" ") };
}

// ---------------------------------------------------------------------------
// Optional LLM polish via Groq. Batched: one call rewrites several blurbs
// (spec §4: keep API usage proportional to shortlist size).

export async function polishWithLlm(
  items: { id: string; context: string; draft: string }[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const key = process.env.GROQ_API_KEY;
  if (!key || items.length === 0) return out;

  const prompt = `You rewrite short "why this is a good match" blurbs for a Grace Hopper Celebration networking app. For each numbered item, rewrite the draft into 1-2 warm, specific sentences using only facts present in the context. Reply with the same numbering, one rewritten blurb per line, no extra commentary.\n\n${items
    .map((it, i) => `${i + 1}. CONTEXT: ${it.context}\nDRAFT: ${it.draft}`)
    .join("\n\n")}`;

  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "llama-3.1-8b-instant",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.4,
        max_tokens: 120 * items.length,
      }),
    });
    if (!res.ok) return out;
    const data = await res.json();
    const text: string = data.choices?.[0]?.message?.content ?? "";
    for (const line of text.split("\n")) {
      const m = line.match(/^(\d+)[.)]\s*(.+)$/);
      if (m) {
        const idx = Number(m[1]) - 1;
        if (items[idx]) out.set(items[idx].id, m[2].trim());
      }
    }
  } catch {
    // LLM polish is best-effort; templated drafts are already usable.
  }
  return out;
}
