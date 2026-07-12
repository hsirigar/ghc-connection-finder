import type { Attendee } from "@prisma/client";
import { prisma } from "./db";
import { cosine, embedBatch, matchThresholdPercent, toMatchPercent } from "./embeddings";
import { companyPrep, personWhy, polishWithLlm, sessionWhy, speakerWhy } from "./explanations";
import {
  attendeeEmbeddingText,
  companyEmbeddingText,
  sessionEmbeddingText,
  speakerEmbeddingText,
} from "./profileText";
import { bytesToEmbedding, embeddingToBytes, fromJson } from "./serialize";
import { visibleCompanyWhere, visibleSpeakerWhere } from "./visibility";

// The matching engine (spec §4, §12). Runs as a batch over one attendee or
// everyone; in-memory brute-force cosine similarity, which at low-thousands of
// 384-dim vectors is a few milliseconds - a vector DB would be pure overhead
// (spec §7).

export type SessionMatch = { sessionId: string; speakerId: string; percent: number; why: string };
export type SpeakerMatch = { speakerId: string; percent: number; why: string };
export type PersonMatch = { attendeeId: string; percent: number; why: string; icebreaker: string };
export type CompanyMatch = { companyId: string; percent: number; why: string; prepBlurb: string };

// LLM polish (when enabled) only touches the strongest few matches per
// category, keeping API usage proportional to shortlist size (spec §4).
const LLM_POLISH_TOP_N = 8;

// rolesSeeking -> compatible company seniorityLevels (hard filter, spec §4
// step 1). "other" on either side is treated as compatible-with-anything.
const SENIORITY_COMPAT: Record<string, string[]> = {
  internship: ["intern", "other"],
  new_grad: ["new_grad", "other"],
  other: ["intern", "new_grad", "1-3_yrs", "senior", "other"],
};

function seniorityCompatible(attendee: Attendee, companyLevels: string[]): boolean {
  const seeking = fromJson(attendee.rolesSeeking);
  // No stated preference (or company didn't specify levels): don't filter.
  if (seeking.length === 0 || companyLevels.length === 0) return true;
  const compatible = new Set(seeking.flatMap((r) => SENIORITY_COMPAT[r] ?? []));
  return companyLevels.some((l) => compatible.has(l));
}

/** Compute and persist the attendee's own embedding. */
export async function ensureAttendeeEmbedding(attendeeId: string): Promise<Float32Array> {
  const a = await prisma.attendee.findUniqueOrThrow({ where: { id: attendeeId } });
  const existing = bytesToEmbedding(a.embedding);
  if (existing) return existing;
  const [vec] = await embedBatch([attendeeEmbeddingText(a)]);
  await prisma.attendee.update({ where: { id: attendeeId }, data: { embedding: embeddingToBytes(vec) } });
  return vec;
}

/** Backfill embeddings for any speaker/session/company rows missing one. */
export async function ensureCatalogEmbeddings(): Promise<void> {
  const [speakers, sessions, companies] = await Promise.all([
    prisma.speaker.findMany({ where: { embedding: null }, include: { sessions: true } }),
    prisma.session.findMany({ where: { embedding: null } }),
    prisma.company.findMany({ where: { embedding: null } }),
  ]);
  const texts = [
    ...speakers.map(speakerEmbeddingText),
    ...sessions.map(sessionEmbeddingText),
    ...companies.map(companyEmbeddingText),
  ];
  if (texts.length === 0) return;
  const vecs = await embedBatch(texts);
  let i = 0;
  for (const sp of speakers)
    await prisma.speaker.update({ where: { id: sp.id }, data: { embedding: embeddingToBytes(vecs[i++]) } });
  for (const s of sessions)
    await prisma.session.update({ where: { id: s.id }, data: { embedding: embeddingToBytes(vecs[i++]) } });
  for (const c of companies)
    await prisma.company.update({ where: { id: c.id }, data: { embedding: embeddingToBytes(vecs[i++]) } });
}

/** Force-refresh a speaker's aggregate embedding (call after sessions change). */
export async function refreshSpeakerEmbedding(speakerId: string): Promise<void> {
  const sp = await prisma.speaker.findUniqueOrThrow({ where: { id: speakerId }, include: { sessions: true } });
  const [vec] = await embedBatch([speakerEmbeddingText(sp)]);
  await prisma.speaker.update({ where: { id: speakerId }, data: { embedding: embeddingToBytes(vec) } });
}

export async function computeMatchesForAttendee(attendeeId: string): Promise<void> {
  const me = await prisma.attendee.findUnique({ where: { id: attendeeId } });
  // Matches are only computed for verified attendees (verification is the
  // gate that makes a submission "real", spec §6).
  if (!me || !me.emailVerified) return;

  await ensureCatalogEmbeddings();
  const myVec = await ensureAttendeeEmbedding(attendeeId);
  const threshold = matchThresholdPercent();

  // --- Candidate pools with hard filters applied in the query (spec §4/§5) ---
  const [speakers, allCompanies, people] = await Promise.all([
    prisma.speaker.findMany({ where: visibleSpeakerWhere, include: { sessions: true } }),
    me.roleType === "student" || me.roleType === "career_switcher"
      ? prisma.company.findMany({ where: visibleCompanyWhere })
      : Promise.resolve([]),
    // People matches require contact_visible on BOTH sides (spec §5).
    me.contactVisible
      ? prisma.attendee.findMany({
          where: { contactVisible: true, emailVerified: true, flagged: false, id: { not: me.id } },
        })
      : Promise.resolve([]),
  ]);

  // Only companies with confirmed recruiting data are matchable. Scraped
  // exhibitors are sponsors/exhibitors until someone lists actual roles -
  // recommending "visit this booth for a job" without knowing they're hiring
  // would be a false promise. They stay browsable in the directory.
  const companies = allCompanies.filter(
    (c) => fromJson(c.rolesHiring).length > 0 || fromJson(c.seniorityLevels).length > 0
  );

  const scored = <T>(items: T[], vecOf: (t: T) => Float32Array | null) =>
    items
      .map((item) => {
        const v = vecOf(item);
        return { item, percent: v ? toMatchPercent(cosine(myVec, v)) : 0 };
      })
      .filter((x) => x.percent >= threshold)
      .sort((a, b) => b.percent - a.percent);

  // §12: no fixed top-k - everything above the threshold is shown.
  const speakerMatches: SpeakerMatch[] = scored(speakers, (sp) => bytesToEmbedding(sp.embedding)).map(
    ({ item, percent }) => ({ speakerId: item.id, percent, why: speakerWhy(me, item) })
  );

  const allSessions = speakers.flatMap((sp) => sp.sessions.map((s) => ({ ...s, speaker: sp })));
  const sessionMatches: SessionMatch[] = scored(allSessions, (s) => bytesToEmbedding(s.embedding)).map(
    ({ item, percent }) => ({ sessionId: item.id, speakerId: item.speakerId, percent, why: sessionWhy(me, item) })
  );

  const personMatches: PersonMatch[] = scored(people, (p) => bytesToEmbedding(p.embedding)).map(
    ({ item, percent }) => {
      const { why, icebreaker } = personWhy(me, item);
      return { attendeeId: item.id, percent, why, icebreaker };
    }
  );

  const companyMatches: CompanyMatch[] = scored(companies, (c) =>
    seniorityCompatible(me, fromJson(c.seniorityLevels)) ? bytesToEmbedding(c.embedding) : null
  ).map(({ item, percent }) => {
    const { why, prepBlurb } = companyPrep(me, item);
    return { companyId: item.id, percent, why, prepBlurb };
  });

  // Optional LLM polish for the strongest matches only.
  if (process.env.GROQ_API_KEY) {
    const meCtx = attendeeEmbeddingText(me);
    const speakerById = new Map(speakers.map((s) => [s.id, s]));
    const items = [
      ...speakerMatches.slice(0, LLM_POLISH_TOP_N).map((m) => ({
        id: `sp:${m.speakerId}`,
        context: `Attendee: ${meCtx} | Speaker: ${speakerEmbeddingText(speakerById.get(m.speakerId)!)}`,
        draft: m.why,
      })),
      ...companyMatches.slice(0, LLM_POLISH_TOP_N).map((m) => ({
        id: `co:${m.companyId}`,
        context: `Attendee: ${meCtx} | Company: ${companyEmbeddingText(companies.find((c) => c.id === m.companyId)!)}`,
        draft: m.prepBlurb,
      })),
    ];
    const polished = await polishWithLlm(items);
    for (const m of speakerMatches) {
      const p = polished.get(`sp:${m.speakerId}`);
      if (p) m.why = p;
    }
    for (const m of companyMatches) {
      const p = polished.get(`co:${m.companyId}`);
      if (p) m.prepBlurb = p;
    }
  }

  await prisma.matchResult.upsert({
    where: { attendeeId: me.id },
    create: {
      attendeeId: me.id,
      topSpeakers: JSON.stringify(speakerMatches),
      topSessions: JSON.stringify(sessionMatches),
      topPeople: JSON.stringify(personMatches),
      topCompanies: JSON.stringify(companyMatches),
    },
    update: {
      topSpeakers: JSON.stringify(speakerMatches),
      topSessions: JSON.stringify(sessionMatches),
      topPeople: JSON.stringify(personMatches),
      topCompanies: JSON.stringify(companyMatches),
      computedAt: new Date(),
    },
  });
}

/** Recompute matches for every verified attendee (batch job / after catalog changes). */
export async function recomputeAllMatches(): Promise<number> {
  const attendees = await prisma.attendee.findMany({ where: { emailVerified: true }, select: { id: true } });
  for (const a of attendees) await computeMatchesForAttendee(a.id);
  return attendees.length;
}
