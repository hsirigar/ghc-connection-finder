import { prisma } from "@/lib/db";
import { cached } from "@/lib/cache";
import { jsonError, requireAdmin } from "@/lib/api";
import { SYNC_ATTEMPT_KEY, SYNC_SUCCESS_KEY } from "@/lib/sync";

// Prometheus-format metrics for a Grafana (Cloud) dashboard or any scraper.
// Auth: x-admin-token header / ?adminToken= (same secret as /admin), or
// Authorization: Bearer <ADMIN_TOKEN> for scrapers that only speak Bearer.
//
// Eleven queries a call, so the scrape interval used to set the floor on how
// often Postgres was woken. That is half of what exhausted the database's
// monthly compute allowance in September 2026. The results are now cached in
// process for METRICS_CACHE_MS (default 1 hour): scrape as often as you like,
// the database is touched at most once an hour. These are slow-moving counts,
// so an hour of staleness costs nothing a dashboard would notice.
const CACHE_MS = Number(process.env.METRICS_CACHE_MS ?? 60 * 60 * 1000);

export async function GET(req: Request) {
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const authed = requireAdmin(req) || (Boolean(bearer) && bearer === process.env.ADMIN_TOKEN);
  if (!authed) return jsonError(401, "Unauthorized");

  const { value: snapshot, ageMs } = await cached("metrics", CACHE_MS, async () => {
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [
      attendees,
      verified,
      speakers,
      sessions,
      sessionsWithAbstract,
      companies,
      planItems,
      files,
      events,
      lastSync,
      lastSyncAttempt,
    ] = await Promise.all([
      prisma.attendee.count(),
      prisma.attendee.count({ where: { emailVerified: true } }),
      prisma.speaker.count(),
      prisma.session.count(),
      prisma.session.count({ where: { NOT: { sessionAbstract: "" } } }),
      prisma.company.count(),
      prisma.planItem.count(),
      prisma.storedFile.count(),
      prisma.appEvent.groupBy({ by: ["name"], _count: true, where: { createdAt: { gte: dayAgo } } }),
      // The *successful* sync stamp: the Grafana staleness alert has to fire
      // when the data stops arriving, not merely when the job stops running.
      prisma.meta.findUnique({ where: { key: SYNC_SUCCESS_KEY } }),
      prisma.meta.findUnique({ where: { key: SYNC_ATTEMPT_KEY } }),
    ]);
    return {
      attendees,
      verified,
      speakers,
      sessions,
      sessionsWithAbstract,
      companies,
      planItems,
      files,
      events: events.map((e) => ({ name: e.name, count: e._count })),
      lastSync,
      lastSyncAttempt,
    };
  });

  const {
    attendees,
    verified,
    speakers,
    sessions,
    sessionsWithAbstract,
    companies,
    planItems,
    files,
    events,
    lastSync,
    lastSyncAttempt,
  } = snapshot;

  const lastSyncTs = lastSync ? Math.floor(Date.parse(lastSync.value) / 1000) : 0;
  const lastAttemptTs = lastSyncAttempt ? Math.floor(Date.parse(lastSyncAttempt.value) / 1000) : 0;
  const lines = [
    "# HELP ghc_attendees_total Total attendee profiles",
    "# TYPE ghc_attendees_total gauge",
    `ghc_attendees_total ${attendees}`,
    "# TYPE ghc_attendees_verified gauge",
    `ghc_attendees_verified ${verified}`,
    "# TYPE ghc_speakers_total gauge",
    `ghc_speakers_total ${speakers}`,
    "# TYPE ghc_sessions_total gauge",
    `ghc_sessions_total ${sessions}`,
    "# TYPE ghc_sessions_with_abstract gauge",
    `ghc_sessions_with_abstract ${sessionsWithAbstract}`,
    "# TYPE ghc_companies_total gauge",
    `ghc_companies_total ${companies}`,
    "# TYPE ghc_plan_items_total gauge",
    `ghc_plan_items_total ${planItems}`,
    "# TYPE ghc_files_total gauge",
    `ghc_files_total ${files}`,
    "# HELP ghc_last_sync_timestamp_seconds Unix time of the last catalog sync that returned trustworthy data",
    "# TYPE ghc_last_sync_timestamp_seconds gauge",
    `ghc_last_sync_timestamp_seconds ${lastSyncTs}`,
    "# HELP ghc_last_sync_attempt_timestamp_seconds Unix time of the last catalog sync attempt, successful or not",
    "# TYPE ghc_last_sync_attempt_timestamp_seconds gauge",
    `ghc_last_sync_attempt_timestamp_seconds ${lastAttemptTs}`,
    "# HELP ghc_events_24h App events in the last 24 hours by name",
    "# TYPE ghc_events_24h gauge",
    ...events.map((e) => `ghc_events_24h{name="${e.name}"} ${e.count}`),
    // How stale these numbers are, so a dashboard can tell a cached scrape
    // from a fresh one rather than mistaking the cache for a frozen system.
    "# HELP ghc_metrics_cache_age_seconds Age of these cached figures",
    "# TYPE ghc_metrics_cache_age_seconds gauge",
    `ghc_metrics_cache_age_seconds ${Math.round(ageMs / 1000)}`,
  ];
  return new Response(lines.join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; version=0.0.4; charset=utf-8" },
  });
}
