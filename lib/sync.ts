import { prisma } from "./db";
import { ensureCatalogEmbeddings, recomputeAllMatches } from "./matching";
import { sectorTagsFor } from "./sectorTags";
import { fromJson, toJson } from "./serialize";

// Weekly GHC data sync (spec §8). The official catalog at ghc.anitab.org is a
// RainFocus widget; its public search API (the same one every visitor's
// browser calls) exposes three content types, all of which we pull:
//   - session   (full session details incl. abstract - publishes gradually)
//   - speaker   (the complete accepted-speaker list, published early: ~779 for
//                GHC 26, each with their session titles even before the
//                session itself is published)
//   - exhibitor (companies at the expo: ~80 for GHC 26)
// The profile/widget IDs below were extracted from the public catalog page -
// client-side values shipped to every visitor, not secrets, but they may
// rotate; override via env if the sync starts erroring.
//
// If AnitaB moves platforms, only the fetch functions need replacing - the
// merge/dedupe logic is source-agnostic (stable external IDs, name fallback).

const RF_URL = "https://events.rainfocus.com/api/search";
const RF_PROFILE = () => process.env.GHC_RF_PROFILE_ID || "Xh5jjihi5L8EwEEjIplZkG9RmEmsmPEk";
const RF_WIDGET = () => process.env.GHC_RF_WIDGET_ID || "nZeaLE1j83n6gXiMHiTabDVB3jCLgG0P";
// The widget is already scoped to one event, but items are dropped unless
// their eventId matches this too - belt-and-braces against ever mixing in a
// previous year's data. GHC 26's eventId is "176350022475100ghc26".
const RF_EVENT_MATCH = () => process.env.GHC_RF_EVENT_MATCH || "ghc26";

type RfSessionRef = { sessionID?: string; title?: string; speakerRole?: string; published?: string };

type RfParticipant = {
  speakerId?: string;
  fullName?: string;
  globalFullName?: string;
  firstName?: string;
  lastName?: string;
  jobTitle?: string;
  companyName?: string;
  session?: RfSessionRef[];
};

type RfTime = { dayName?: string; date?: string; startTimeFormatted?: string; endTimeFormatted?: string; room?: string };

type RfSession = {
  sessionID: string;
  title: string;
  type?: string;
  abstract?: string;
  participants?: RfParticipant[];
  times?: RfTime[];
  attributevalues?: { attribute_id: string; value: string }[];
};

type RfExhibitor = {
  exhibitorID: string;
  name: string;
  externalLink?: string;
  linkedinLink?: string;
  booths?: unknown[];
  attributevalues?: { attribute_id: string; value: string }[];
};

type RfType = "session" | "speaker" | "exhibitor";

async function rfQuery<T>(type: RfType, search?: string): Promise<{ items: T[]; total: number }> {
  const params: Record<string, string> = { type, size: "50" };
  if (search) params.search = search;
  const res = await fetch(RF_URL, {
    method: "POST",
    headers: {
      rfapiprofileid: RF_PROFILE(),
      rfwidgetid: RF_WIDGET(),
      "Content-Type": "application/x-www-form-urlencoded",
      Origin: "https://ghc.anitab.org",
      Referer: "https://ghc.anitab.org/",
    },
    body: new URLSearchParams(params).toString(),
  });
  if (!res.ok) throw new Error(`RainFocus API returned ${res.status} for type=${type}`);
  const data = await res.json();
  if (data.responseCode !== "0") throw new Error(`RainFocus API error (${type}): ${data.responseMessage}`);
  const items: T[] = (data.sectionList ?? []).flatMap((s: { items?: T[] }) => s.items ?? []);
  return {
    // Guard: only items belonging to the configured event year survive.
    items: items.filter((it) => {
      const ev = (it as { eventId?: string }).eventId;
      return !ev || ev.includes(RF_EVENT_MATCH());
    }),
    total: Number(data.totalSearchItems ?? 0),
  };
}

// Elasticsearch-default stopwords: querying one of these returns 0 regardless
// of matching items, so those prefixes must be expanded rather than trusted.
const ES_STOPWORDS = new Set(
  "a an and are as at be but by for if in into is it no not of on or such that the their then there these they this to was will with".split(" ")
);

const PREFIX_ALPHABET = [..."abcdefghijklmnopqrstuvwxyz0123456789"];

/**
 * Fetch a complete RainFocus result set. This API profile ignores the `from`
 * offset (any value > 0 returns an empty page) and caps every response at 50
 * items, so plain pagination can't reach the ~800 GHC speakers. Workaround:
 * walk full-text search prefixes (a, b, … then ba, bo, … wherever a bucket
 * overflows the cap), unioning results by a stable key. Coverage is verified
 * against the server-reported total and logged if short.
 */
async function rfFetchAll<T>(type: RfType, keyOf: (item: T) => string): Promise<T[]> {
  const out = new Map<string, T>();
  const base = await rfQuery<T>(type, undefined);
  for (const it of base.items) out.set(keyOf(it), it);
  const grandTotal = base.total;
  if (out.size >= grandTotal) return [...out.values()];

  const queue = [...PREFIX_ALPHABET];
  let requests = 0;
  const MAX_REQUESTS = 2500; // hard safety cap
  const CONCURRENCY = 8;

  while (queue.length > 0 && out.size < grandTotal && requests < MAX_REQUESTS) {
    const batch = queue.splice(0, CONCURRENCY);
    requests += batch.length;
    const results = await Promise.all(batch.map((prefix) => rfQuery<T>(type, prefix)));
    for (const [i, { items, total }] of results.entries()) {
      for (const it of items) out.set(keyOf(it), it);
      // Overflowing bucket (or stopword, which lies with total=0): split deeper.
      const prefix = batch[i];
      if ((total > items.length || ES_STOPWORDS.has(prefix)) && prefix.length < 4) {
        queue.push(...PREFIX_ALPHABET.map((c) => prefix + c));
      }
    }
  }

  if (out.size < grandTotal) {
    console.warn(`[sync] ${type}: collected ${out.size} of ${grandTotal} after ${requests} prefix queries`);
  }
  return [...out.values()];
}

function participantName(p: RfParticipant): string {
  return p.fullName || p.globalFullName || [p.firstName, p.lastName].filter(Boolean).join(" ");
}

function sessionTopics(s: RfSession): string[] {
  // Track/type attributes are the closest thing the catalog has to topic tags.
  return (s.attributevalues ?? [])
    .filter((a) => ["Track", "SessionType", "FormatType", "Topic", "Level"].includes(a.attribute_id))
    .map((a) => a.value);
}

// Human-readable and machine-parseable (ICS export, now/next view):
// "Tuesday 2026-10-27 04:00 PM - 06:00 PM". End time included when the
// catalog provides it so calendar entries get real durations.
function sessionTimeString(s: RfSession): string | null {
  const t = s.times?.[0];
  if (!t) return null;
  const start = [t.dayName, t.date, t.startTimeFormatted].filter(Boolean).join(" ");
  if (!start) return null;
  return t.endTimeFormatted ? `${start} - ${t.endTimeFormatted}` : start;
}

function mapSessionType(rfType: string | undefined, speakerRole: string | undefined): string {
  const t = (rfType ?? "").toLowerCase();
  if (t.includes("workshop")) return "workshop";
  if (t.includes("panel")) return "panel";
  if (!rfType && (speakerRole ?? "").toLowerCase().includes("panel")) return "panel";
  return "talk";
}

/** Upsert one speaker from RainFocus data. Returns the DB id, or null if unusable. */
async function upsertSpeaker(p: RfParticipant, counters: { createdSpeakers: number }): Promise<string | null> {
  const name = participantName(p);
  if (!name) return null;
  const externalId = p.speakerId ? `rf-${p.speakerId}` : null;

  // Dedupe order: stable external ID, then exact name for entries added
  // manually/self-registered before the scrape ran.
  const existing =
    (externalId && (await prisma.speaker.findUnique({ where: { externalId } }))) ||
    (await prisma.speaker.findFirst({ where: { name } }));

  if (existing) {
    // Never overwrite fields a human provided on claimed listings; only fill
    // blanks and keep the externalId linked.
    await prisma.speaker.update({
      where: { id: existing.id },
      data: {
        externalId: existing.externalId ?? externalId,
        title: existing.title || p.jobTitle || null,
        company: existing.company || p.companyName || null,
      },
    });
    return existing.id;
  }
  const created = await prisma.speaker.create({
    data: {
      externalId,
      name,
      title: p.jobTitle || null,
      company: p.companyName || null,
      // The catalog provides no LinkedIn/email; empty until the person claims
      // the listing (UI hides empty links).
      linkedinUrl: "",
      realEmail: "",
      source: "scraped",
    },
  });
  counters.createdSpeakers++;
  return created.id;
}

export type SyncResult = { summary: string };

export async function runGhcSync(): Promise<SyncResult> {
  let sessions: RfSession[];
  let speakers: RfParticipant[];
  let exhibitors: RfExhibitor[];
  try {
    [sessions, speakers, exhibitors] = await Promise.all([
      rfFetchAll<RfSession>("session", (s) => s.sessionID),
      rfFetchAll<RfParticipant>("speaker", (p) => p.speakerId ?? participantName(p)),
      rfFetchAll<RfExhibitor>("exhibitor", (e) => e.exhibitorID),
    ]);
  } catch (e) {
    const msg = `GHC sync failed: ${e instanceof Error ? e.message : String(e)}`;
    console.error(`[sync] ${msg}`);
    return { summary: msg };
  }

  const counters = { createdSpeakers: 0 };
  let createdSessions = 0;
  let updatedSessions = 0;
  let createdCompanies = 0;
  const staleSpeakerIds = new Set<string>(); // speakers whose aggregate embedding must be redone

  // --- 1. Speaker catalog (the most complete source) --------------------
  // Each speaker record also lists their accepted sessions (title + role)
  // before those sessions are published in the session catalog, so we create
  // stub sessions now; step 2 enriches them (abstract, times) via the same
  // stable externalId once published.
  for (const p of speakers) {
    // Speakers with no session information are skipped entirely: their topic
    // is unknown, so they can't be matched or meaningfully browsed. If they
    // want in, they self-add with a mandatory session.
    const sessionRefs = (p.session ?? []).filter((r) => r.sessionID && r.title);
    if (sessionRefs.length === 0) continue;
    const dbId = await upsertSpeaker(p, counters);
    if (!dbId) continue;
    for (const ref of sessionRefs) {
      if (!ref.sessionID || !ref.title) continue;
      const externalId = `rf-${ref.sessionID}`;
      const existing = await prisma.session.findUnique({ where: { externalId } });
      if (existing) continue; // full session sync (step 2) owns updates
      await prisma.session.create({
        data: {
          externalId,
          speakerId: dbId,
          sessionTitle: ref.title,
          sessionType: mapSessionType(undefined, ref.speakerRole),
          sessionAbstract: "",
          topics: toJson([]),
        },
      });
      createdSessions++;
      staleSpeakerIds.add(dbId);
    }
  }

  // --- 2. Published sessions (full details incl. abstract) --------------
  for (const rf of sessions) {
    if (!rf.title || !rf.sessionID) continue;
    const participants = (rf.participants ?? []).filter((p) => p.speakerId || participantName(p));

    let primarySpeakerDbId: string | null = null;
    for (const [i, p] of participants.entries()) {
      const dbId = await upsertSpeaker(p, counters);
      if (dbId && i === 0) primarySpeakerDbId = dbId;
    }

    const sessionData = {
      sessionTitle: rf.title,
      sessionType: mapSessionType(rf.type, undefined),
      sessionAbstract: rf.abstract ?? "",
      track: (rf.attributevalues ?? []).find((a) => a.attribute_id === "Track")?.value ?? null,
      topics: toJson(sessionTopics(rf)),
      sessionTime: sessionTimeString(rf),
      sessionLocation: rf.times?.[0]?.room ?? null,
      embedding: null, // content may have changed -> recompute lazily
    };

    const existingSession = await prisma.session.findUnique({ where: { externalId: `rf-${rf.sessionID}` } });
    if (existingSession) {
      await prisma.session.update({ where: { id: existingSession.id }, data: sessionData });
      updatedSessions++;
      staleSpeakerIds.add(existingSession.speakerId);
    } else if (primarySpeakerDbId) {
      await prisma.session.create({
        data: { ...sessionData, externalId: `rf-${rf.sessionID}`, speakerId: primarySpeakerDbId },
      });
      createdSessions++;
      staleSpeakerIds.add(primarySpeakerDbId);
    }
  }

  // --- 3. Exhibitors -> company listings --------------------------------
  // The exhibitor catalog has no roles/skills data, so scraped companies
  // start as thin directory entries (name, LinkedIn when present, sponsor
  // tier as a prep note) that recruiters can claim and enrich.
  for (const ex of exhibitors) {
    if (!ex.name || !ex.exhibitorID) continue;
    const externalId = `rf-${ex.exhibitorID}`;
    const tier = (ex.attributevalues ?? []).find((a) => a.attribute_id === "SponsorCatalogTabName")?.value;

    // The exhibitor catalog has no sector data yet; fall back to curated
    // sector tags for known exhibitors so the directory is filterable. A
    // claimed listing's own tags always take precedence.
    const sectorTags = sectorTagsFor(ex.name);

    const existing =
      (await prisma.company.findUnique({ where: { externalId } })) ||
      (await prisma.company.findFirst({ where: { name: ex.name.trim() } }));
    if (existing) {
      const needsTags = existing.source === "scraped" && fromJson(existing.focusAreas).length === 0 && sectorTags.length > 0;
      await prisma.company.update({
        where: { id: existing.id },
        data: {
          externalId: existing.externalId ?? externalId,
          companyLinkedin: existing.companyLinkedin || ex.linkedinLink || "",
          companyWebsite: existing.companyWebsite || ex.externalLink || "",
          ...(needsTags ? { focusAreas: toJson(sectorTags), embedding: null } : {}),
        },
      });
    } else {
      await prisma.company.create({
        data: {
          externalId,
          name: ex.name.trim(),
          companyLinkedin: ex.linkedinLink || "",
          companyWebsite: ex.externalLink || "",
          rolesHiring: toJson([]),
          seniorityLevels: toJson([]),
          focusAreas: toJson(sectorTags),
          skillsSought: toJson([]),
          prepNotes: tier ? `GHC sponsor category: ${tier}` : null,
          contactName: "",
          realEmail: "",
          source: "scraped",
        },
      });
      createdCompanies++;
    }
  }

  // --- 4. Embeddings + matching ------------------------------------------
  // Null out stale aggregate embeddings, then backfill everything missing in
  // batches; re-run matching if anything changed (spec §8).
  if (staleSpeakerIds.size > 0) {
    await prisma.speaker.updateMany({ where: { id: { in: [...staleSpeakerIds] } }, data: { embedding: null } });
  }
  await ensureCatalogEmbeddings();
  const changed = counters.createdSpeakers + createdSessions + updatedSessions + createdCompanies > 0;
  const attendees = changed ? await recomputeAllMatches() : 0;

  await prisma.meta.upsert({
    where: { key: "last_ghc_sync" },
    create: { key: "last_ghc_sync", value: new Date().toISOString() },
    update: { value: new Date().toISOString() },
  });

  const summary =
    `Sync done: catalog has ${speakers.length} speakers, ${sessions.length} published sessions, ${exhibitors.length} exhibitors. ` +
    `Created ${counters.createdSpeakers} speakers, ${createdSessions} sessions (${updatedSessions} updated), ${createdCompanies} companies; ` +
    `matches recomputed for ${attendees} attendees.`;
  console.log(`[sync] ${summary}`);
  return { summary };
}

/** Run the sync if it hasn't run in the last 7 days. */
export async function runGhcSyncIfDue(): Promise<void> {
  const last = await prisma.meta.findUnique({ where: { key: "last_ghc_sync" } });
  const lastTime = last ? Date.parse(last.value) : 0;
  if (Date.now() - lastTime > 7 * 24 * 60 * 60 * 1000) await runGhcSync();
}
