import { prisma } from "./db";
import { ensureCatalogEmbeddings, recomputeAllMatches } from "./matching";
import { sectorTagsFor } from "./sectorTags";
import { newAccessToken } from "./tokens";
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
// Widget of ghc.anitab.org/speakers. In late September AnitaB emptied the
// original /session-catalog widget (nZeaLE1j83n6gXiMHiTabDVB3jCLgG0P: 3
// sessions, 0 speakers) and published the full program, with abstracts,
// times and rooms, through this one. If the sync goes empty again, check
// which widgetId the GHC pages embed now before suspecting the API.
const RF_WIDGET = () => process.env.GHC_RF_WIDGET_ID || "n9bjUewMR3w6rSHvUvovx1Je6staEtEi";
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
 * overflows the cap), unioning results by a stable key.
 *
 * Returns the server-reported total alongside the items so the caller can
 * judge coverage. A shortfall used to be a console.warn and nothing else,
 * which meant an incomplete (or empty) fetch looked exactly like a healthy
 * one to every monitor we have. See assessFetch() for what happens now.
 */
async function rfFetchAll<T>(
  type: RfType,
  keyOf: (item: T) => string
): Promise<{ items: T[]; reportedTotal: number }> {
  const out = new Map<string, T>();
  const base = await rfQuery<T>(type, undefined);
  for (const it of base.items) out.set(keyOf(it), it);
  const grandTotal = base.total;
  if (out.size >= grandTotal) return { items: [...out.values()], reportedTotal: grandTotal };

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
  return { items: [...out.values()], reportedTotal: grandTotal };
}

/**
 * Sanity gate between "we fetched something" and "we believe it".
 *
 * The catalog is an upstream we do not control: AnitaB republishes it, and in
 * September 2026 the speaker and exhibitor feeds went from ~780 and ~80 items
 * to zero while still answering HTTP 200 with responseCode 0. The merge is
 * additive, so nothing was deleted, but the sync recorded a successful run and
 * every monitor stayed green over a catalog that had stopped arriving.
 *
 * So: compare what arrived against what we already hold from previous syncs.
 *   - empty     - upstream returned nothing while the DB holds catalog rows.
 *   - collapsed - upstream returned less than half of what we already hold.
 *   - shortfall - our own prefix walk did not reach the server-reported total.
 * The first two block that content type from being merged (there is nothing
 * trustworthy to merge) and make the whole run unsuccessful. A shortfall is
 * recorded but still merged, since partial catalog data is better than none.
 */
export type SyncAnomaly = {
  type: RfType;
  kind: "empty" | "collapsed" | "shortfall";
  fetched: number;
  reportedTotal: number;
  known: number;
};

// Below this many known rows the ratio test is noise (an early-season catalog
// legitimately grows from nothing), so only the empty check applies.
const COLLAPSE_MIN_KNOWN = 10;
const COLLAPSE_RATIO = 0.5;

function assessFetch(
  type: RfType,
  fetched: number,
  reportedTotal: number,
  known: number
): { anomaly: SyncAnomaly | null; blocked: boolean } {
  const at = (kind: SyncAnomaly["kind"]): SyncAnomaly => ({ type, kind, fetched, reportedTotal, known });
  if (fetched === 0 && known > 0) return { anomaly: at("empty"), blocked: true };
  if (known >= COLLAPSE_MIN_KNOWN && fetched < known * COLLAPSE_RATIO) {
    return { anomaly: at("collapsed"), blocked: true };
  }
  if (fetched < reportedTotal) return { anomaly: at("shortfall"), blocked: false };
  return { anomaly: null, blocked: false };
}

export function describeAnomaly(a: SyncAnomaly): string {
  switch (a.kind) {
    case "empty":
      return `${a.type}: upstream returned 0 items but we hold ${a.known}; skipped (catalog unpublished or the API changed)`;
    case "collapsed":
      return `${a.type}: upstream returned ${a.fetched}, less than half the ${a.known} we hold; skipped as untrustworthy`;
    case "shortfall":
      return `${a.type}: collected ${a.fetched} of ${a.reportedTotal} reported; merged anyway, coverage incomplete`;
  }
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
      accessToken: newAccessToken(),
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

export type SyncResult = { summary: string; ok: boolean; anomalies: SyncAnomaly[] };

/** Meta keys: every attempt, and separately the last one we trust. */
export const SYNC_ATTEMPT_KEY = "last_ghc_sync";
export const SYNC_SUCCESS_KEY = "last_ghc_sync_ok";
export const SYNC_STATUS_KEY = "last_ghc_sync_status";

async function recordSyncOutcome(result: SyncResult): Promise<void> {
  const now = new Date().toISOString();
  const status = JSON.stringify({
    at: now,
    ok: result.ok,
    summary: result.summary,
    anomalies: result.anomalies,
  });
  const writes = [
    prisma.meta.upsert({
      where: { key: SYNC_ATTEMPT_KEY },
      create: { key: SYNC_ATTEMPT_KEY, value: now },
      update: { value: now },
    }),
    prisma.meta.upsert({
      where: { key: SYNC_STATUS_KEY },
      create: { key: SYNC_STATUS_KEY, value: status },
      update: { value: status },
    }),
  ];
  // The success stamp is what freshness is measured against, so a failed or
  // anomalous run deliberately leaves the previous one standing and lets it age.
  if (result.ok) {
    writes.push(
      prisma.meta.upsert({
        where: { key: SYNC_SUCCESS_KEY },
        create: { key: SYNC_SUCCESS_KEY, value: now },
        update: { value: now },
      })
    );
  }
  await Promise.all(writes);
}

export async function runGhcSync(): Promise<SyncResult> {
  let sessions: RfSession[];
  let speakers: RfParticipant[];
  let exhibitors: RfExhibitor[];
  const anomalies: SyncAnomaly[] = [];
  try {
    // What we already hold from previous syncs, as the baseline every fetch is
    // judged against. Catalog rows are the ones carrying an upstream ID.
    const [knownSpeakers, knownSessions, knownCompanies] = await Promise.all([
      prisma.speaker.count({ where: { source: "scraped" } }),
      prisma.session.count({ where: { externalId: { not: null } } }),
      prisma.company.count({ where: { source: "scraped" } }),
    ]);

    const [sessionFetch, speakerFetch, exhibitorFetch] = await Promise.all([
      rfFetchAll<RfSession>("session", (s) => s.sessionID),
      rfFetchAll<RfParticipant>("speaker", (p) => p.speakerId ?? participantName(p)),
      rfFetchAll<RfExhibitor>("exhibitor", (e) => e.exhibitorID),
    ]);

    const checks = [
      { fetch: sessionFetch, known: knownSessions, type: "session" as const },
      { fetch: speakerFetch, known: knownSpeakers, type: "speaker" as const },
      { fetch: exhibitorFetch, known: knownCompanies, type: "exhibitor" as const },
    ];
    const blocked = new Set<RfType>();
    for (const c of checks) {
      const { anomaly, blocked: isBlocked } = assessFetch(c.type, c.fetch.items.length, c.fetch.reportedTotal, c.known);
      if (anomaly) anomalies.push(anomaly);
      if (isBlocked) blocked.add(c.type);
    }

    // A blocked type contributes no items, so the merge below simply has
    // nothing to do for it and the existing rows stay exactly as they are.
    sessions = blocked.has("session") ? [] : sessionFetch.items;
    speakers = blocked.has("speaker") ? [] : speakerFetch.items;
    exhibitors = blocked.has("exhibitor") ? [] : exhibitorFetch.items;

    if (blocked.size === checks.length) {
      const result: SyncResult = {
        summary: `GHC sync aborted: no content type returned trustworthy data. ${anomalies.map(describeAnomaly).join("; ")}`,
        ok: false,
        anomalies,
      };
      console.error(`[sync] ${result.summary}`);
      await recordSyncOutcome(result);
      return result;
    }
  } catch (e) {
    const result: SyncResult = {
      summary: `GHC sync failed: ${e instanceof Error ? e.message : String(e)}`,
      ok: false,
      anomalies,
    };
    console.error(`[sync] ${result.summary}`);
    await recordSyncOutcome(result);
    return result;
  }

  const counters = { createdSpeakers: 0 };
  let createdSessions = 0;
  let updatedSessions = 0;
  let contentChangedSessions = 0; // subset of updatedSessions that affects matching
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
    };

    const existingSession = await prisma.session.findUnique({ where: { externalId: `rf-${rf.sessionID}` } });
    if (existingSession) {
      // Only drop the embedding when text the embedding is built from changed.
      // Nulling it on every update made each sync re-embed the whole program
      // (~450 sessions plus their speakers) in one go, which is more than the
      // 512 MB web instance holds next to the server: the October 3 resync
      // was killed for exceeding its memory limit. Time and room changes do
      // not touch matching, so they no longer cost a re-embed or a recompute.
      const contentChanged =
        existingSession.sessionTitle !== sessionData.sessionTitle ||
        existingSession.sessionType !== sessionData.sessionType ||
        existingSession.sessionAbstract !== sessionData.sessionAbstract ||
        existingSession.track !== sessionData.track ||
        existingSession.topics !== sessionData.topics;
      const scheduleChanged =
        existingSession.sessionTime !== sessionData.sessionTime ||
        existingSession.sessionLocation !== sessionData.sessionLocation;
      if (contentChanged || scheduleChanged) {
        await prisma.session.update({
          where: { id: existingSession.id },
          data: { ...sessionData, ...(contentChanged ? { embedding: null } : {}) },
        });
        updatedSessions++;
      }
      if (contentChanged) {
        contentChangedSessions++;
        staleSpeakerIds.add(existingSession.speakerId);
      }
    } else if (primarySpeakerDbId) {
      await prisma.session.create({
        data: { ...sessionData, embedding: null, externalId: `rf-${rf.sessionID}`, speakerId: primarySpeakerDbId },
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
          accessToken: newAccessToken(),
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
  const changed = counters.createdSpeakers + createdSessions + contentChangedSessions + createdCompanies > 0;
  const attendees = changed ? await recomputeAllMatches() : 0;

  // Blocking anomalies (empty/collapsed feeds) mean part of the catalog did
  // not arrive, so the run is not a success even though the rest merged fine.
  const blocking = anomalies.filter((a) => a.kind !== "shortfall");
  const summary =
    `Sync ${blocking.length > 0 ? "incomplete" : "done"}: catalog has ${speakers.length} speakers, ` +
    `${sessions.length} published sessions, ${exhibitors.length} exhibitors. ` +
    `Created ${counters.createdSpeakers} speakers, ${createdSessions} sessions (${updatedSessions} updated), ${createdCompanies} companies; ` +
    `matches recomputed for ${attendees} attendees.` +
    (anomalies.length > 0 ? ` Anomalies: ${anomalies.map(describeAnomaly).join("; ")}` : "");
  const result: SyncResult = { summary, ok: blocking.length === 0, anomalies };
  if (result.ok) console.log(`[sync] ${summary}`);
  else console.error(`[sync] ${summary}`);
  await recordSyncOutcome(result);
  return result;
}

/**
 * Run the sync if it hasn't run in the last 7 days, or in the last day when
 * the previous attempt did not come back clean. An upstream that is briefly
 * empty (mid-republish) should not cost us a full week of staleness.
 */
export async function runGhcSyncIfDue(): Promise<void> {
  const [last, status] = await Promise.all([
    prisma.meta.findUnique({ where: { key: SYNC_ATTEMPT_KEY } }),
    prisma.meta.findUnique({ where: { key: SYNC_STATUS_KEY } }),
  ]);
  const lastTime = last ? Date.parse(last.value) : 0;
  let lastOk = true;
  try {
    if (status) lastOk = Boolean(JSON.parse(status.value).ok);
  } catch {
    lastOk = true; // unparseable status: fall back to the normal weekly cadence
  }
  const interval = (lastOk ? 7 : 1) * 24 * 60 * 60 * 1000;
  if (Date.now() - lastTime > interval) await runGhcSync();
}
