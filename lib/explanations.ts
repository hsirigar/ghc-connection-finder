import type { Attendee, Company, Session, Speaker } from "@prisma/client";
import { fromJson } from "./serialize";

// Explanation generation (spec §4 step 3, §9). Two tiers:
//  1. Templated (default, $0): built from *specific* overlap between what the
//     attendee wrote and the candidate's content - named topics, skills, and
//     abstract keywords, never generic filler.
//  2. GROQ_API_KEY set: the strongest matches get rewritten by Llama 3.3 70B
//     on Groq's free tier (a big model reasons better about "why this fits";
//     14,400 req/day free dwarfs this app's needs, so still $0).

const norm = (t: string) => t.trim().toLowerCase();

function overlap(a: string[], b: string[]): string[] {
  const setB = new Set(b.map(norm));
  return a.filter((t) => setB.has(norm(t)));
}

// Generic words that make an "overlap" meaningless; keyword extraction drops
// them so explanations only cite words that carry signal.
const NOISE = new Set(
  "the and for with from this that your you our their they will have has are was were been being about into over under more most other some such only very just than then when where which while what who whom whose how why can could should would may might must shall grace hopper celebration ghc conference session sessions talk talks workshop panel attendee attendees speaker speakers company companies career careers work working looking learn learning technology tech women engineering software team teams role roles job jobs new grad intern internship student students professional experience experienced skills skill interest interests interested goal goals hoping year years time meet meeting people build building real world insights practical".split(
    " "
  )
);

function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9+#. -]/g, " ")
      .split(/[\s,.]+/)
      .filter((w) => w.length > 3 && !NOISE.has(w))
  );
}

/** Words the attendee actually wrote that also appear in the candidate's content. */
function sharedKeywords(attendeeText: string, candidateText: string, max = 3): string[] {
  const a = keywords(attendeeText);
  const c = keywords(candidateText);
  return [...a].filter((w) => c.has(w)).slice(0, max);
}

function listOut(items: string[], max = 3): string {
  const xs = items.slice(0, max);
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

function attendeeTags(a: Attendee): string[] {
  return [...fromJson(a.topicsOfInterest), ...fromJson(a.skillsToHighlight ?? "[]")];
}

function attendeeFreeText(a: Attendee): string {
  return [a.freeTextGoal, a.freeTextExtra ?? "", fromJson(a.topicsOfInterest).join(" "), fromJson(a.skillsToHighlight ?? "[]").join(" ")].join(" ");
}

export function sessionWhy(a: Attendee, s: Session): string {
  const sharedTags = overlap(fromJson(s.topics), attendeeTags(a));
  const sharedWords = sharedKeywords(attendeeFreeText(a), `${s.sessionTitle} ${s.sessionAbstract}`);
  const specifics = [...new Set([...sharedTags, ...sharedWords])].slice(0, 3);
  if (specifics.length > 0)
    return `Covers ${listOut(specifics)}, which you named in your questionnaire.`;
  if (s.track) return `Sits in the ${s.track} track, the closest track to the interests you listed.`;
  return `Content is close to your stated interests (${listOut(fromJson(a.topicsOfInterest), 2) || "your questionnaire answers"}).`;
}

export function speakerWhy(a: Attendee, sp: Speaker & { sessions: Session[] }): string {
  const allTopics = sp.sessions.flatMap((s) => fromJson(s.topics));
  const sharedTags = overlap(allTopics, attendeeTags(a));
  const sessionText = sp.sessions.map((s) => `${s.sessionTitle} ${s.sessionAbstract}`).join(" ");
  const sharedWords = sharedKeywords(attendeeFreeText(a), `${sp.title ?? ""} ${sessionText}`);
  const specifics = [...new Set([...sharedTags, ...sharedWords])].slice(0, 3);
  const who = [sp.title, sp.company].filter(Boolean).join(", ");
  const talk = sp.sessions[0]?.sessionTitle;
  if (specifics.length > 0)
    return `${who ? `${who}. ` : ""}Speaking on ${listOut(specifics)}${talk ? ` in "${talk}"` : ""} , directly in your stated area.`;
  return `${who ? `${who}. ` : ""}${talk ? `Their session "${talk}" is` : "Their speaking profile is"} the nearest in the lineup to what you said you're targeting.`;
}

// dreamHour persona -> current statuses that embody it, for "they're exactly
// who you said you'd spend an hour with".
const DREAM_HOUR_STATUS: Record<string, (status: string) => boolean> = {
  "a recruiter": (s) => s.includes("recruiter"),
  "a senior engineer": (s) => s.includes("senior") || s.includes("manager"),
  "a founder": (s) => s.includes("founder"),
  "a professor / researcher": (s) => s.includes("professor") || s.includes("academic") || s.includes("phd"),
  "a product leader": (s) => s.includes("manager") || s.includes("director"),
  "a student like me": (s) => s.includes("student") || s.includes("grad"),
};

export function personWhy(a: Attendee, b: Attendee): { why: string; icebreaker: string } {
  // Privacy rule: another attendee's questionnaire answers are never shown,
  // EXCEPT fields whose forms say they're shared with matches: what they can
  // help with (offerHelp) and their conversation starter. Everything else may
  // only be referenced as an overlap the viewer already knows about themselves.
  const sharedTopics = overlap(fromJson(b.topicsOfInterest), fromJson(a.topicsOfInterest));
  const sharedGoals = overlap(fromJson(b.goals), fromJson(a.goals));
  const theyCanHelpMe = overlap(fromJson(b.offerHelp), fromJson(a.wantHelp));
  const iCanHelpThem = overlap(fromJson(b.wantHelp), fromJson(a.offerHelp));
  const sharedConvo = overlap(fromJson(b.convoTopics), fromJson(a.convoTopics));
  const sameSlot =
    a.availability && b.availability && a.availability === b.availability && !a.availability.toLowerCase().includes("no preference");
  const dreamMatch =
    a.dreamHour && b.currentStatus && DREAM_HOUR_STATUS[a.dreamHour.toLowerCase()]?.(b.currentStatus.toLowerCase());

  const whyParts: string[] = [];
  if (dreamMatch) whyParts.push(`they're ${a.dreamHour!.toLowerCase()}, exactly who you said you'd spend an hour with`);
  if (theyCanHelpMe.length > 0) whyParts.push(`they offer ${listOut(theyCanHelpMe, 2)}, which you asked for`);
  if (iCanHelpThem.length > 0) whyParts.push(`you could help them with ${listOut(iCanHelpThem, 2)}`);
  if (sharedTopics.length > 0) whyParts.push(`you share an interest in ${listOut(sharedTopics, 2)}`);
  if (sharedGoals.length > 0 && whyParts.length < 3)
    whyParts.push(`you're both at GHC for ${listOut(sharedGoals.map((g) => g.replace(/_/g, " ")), 2)}`);
  if (sameSlot && whyParts.length < 3) whyParts.push(`you both prefer ${a.availability!.toLowerCase()} coffee chats`);

  const why =
    whyParts.length > 0 ? `${whyParts.slice(0, 3).join("; ")}.` : `Your questionnaire answers overlap strongly with theirs.`;

  // Icebreaker: their stated conversation starter beats anything we invent.
  const icebreaker = b.conversationStarter
    ? `They said they're always happy to talk about ${b.conversationStarter.replace(/\.$/, "")}. Start there.`
    : sharedConvo.length > 0
      ? `"I also wanted to talk about ${sharedConvo[0].toLowerCase()} with someone here. Got a minute?"`
      : sharedTopics.length > 0
        ? `"I'm also into ${sharedTopics[0]}. What are you hoping to find on that at GHC?"`
        : `"What's the one thing you want to walk away from GHC with?"`;
  return { why: why.charAt(0).toUpperCase() + why.slice(1), icebreaker };
}

/** Gap-analysis prep blurb (spec §4): what to highlight vs. what to brush up on. */
export function companyPrep(a: Attendee, c: Company): { why: string; prepBlurb: string } {
  const skillsSought = fromJson(c.skillsSought);
  const rolesHiring = fromJson(c.rolesHiring);
  const mySkills = fromJson(a.skillsToHighlight ?? "[]");
  const myRoles = fromJson(a.rolesSeeking ?? "[]").map((r) => r.replace("_", " "));

  const have = overlap(skillsSought, mySkills);
  const missing = skillsSought.filter((s) => !have.some((h) => norm(h) === norm(s))).slice(0, 2);
  const sharedFocus = overlap(fromJson(c.focusAreas), attendeeTags(a));

  const whyParts: string[] = [];
  if (rolesHiring.length > 0) whyParts.push(`hiring ${listOut(rolesHiring, 2)}${myRoles.length ? ` - you're seeking ${listOut(myRoles, 2)}` : ""}`);
  if (sharedFocus.length > 0) whyParts.push(`works in ${listOut(sharedFocus, 2)}, which you listed`);
  const why = whyParts.length > 0 ? `${c.name}: ${whyParts.join("; ")}.` : `${c.name}'s listed roles align with your questionnaire.`;

  const prepParts: string[] = [];
  if (have.length > 0) prepParts.push(`Open with your ${listOut(have)}; it's on their wanted list.`);
  if (missing.length > 0) prepParts.push(`They also want ${listOut(missing)}; skim the basics beforehand so it doesn't stall the conversation.`);
  if (c.prepNotes && !c.prepNotes.startsWith("GHC sponsor category")) prepParts.push(c.prepNotes);
  if (prepParts.length === 0) prepParts.push(`Check their careers page and bring one specific question about the team's current work.`);
  return { why, prepBlurb: prepParts.join(" ") };
}

// ---------------------------------------------------------------------------
// Optional LLM rewrite via Groq. Batched: one call rewrites several blurbs
// (spec §4: keep API usage proportional to shortlist size). Llama 3.3 70B -
// the biggest free-tier model - because 2-sentence "why this fits" quality
// tracks model reasoning ability, and at this volume it's $0 either way.

const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

export async function polishWithLlm(
  items: { id: string; context: string; draft: string }[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const key = process.env.GROQ_API_KEY;
  if (!key || items.length === 0) return out;

  const prompt = `You write "why this is a good match" notes for a Grace Hopper Celebration prep tool. For each numbered item, rewrite the DRAFT into 1-2 concrete sentences for the attendee (address them as "you"). Rules: cite the specific shared topics/skills/roles found in CONTEXT; no filler like "great opportunity" or "don't miss"; never invent facts not in CONTEXT; keep each under 40 words. Reply with the same numbering, one note per line, nothing else.\n\n${items
    .map((it, i) => `${i + 1}. CONTEXT: ${it.context}\nDRAFT: ${it.draft}`)
    .join("\n\n")}`;

  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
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
