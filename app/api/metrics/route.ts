import { prisma } from "@/lib/db";
import { cached } from "@/lib/cache";
import { jsonError, requireAdmin } from "@/lib/api";

// Prometheus-format metrics for a Grafana (Cloud) dashboard or any scraper.
// Auth: x-admin-token header / ?adminToken= (same secret as /admin), or
// Authorization: Bearer <ADMIN_TOKEN> for scrapers that only speak Bearer.
//
// The scrape interval used to set the floor on how often Postgres was woken.
// That is half of what exhausted the database's monthly compute allowance in
// September 2026. The results are now cached in process for METRICS_CACHE_MS
// (default 1 hour): scrape as often as you like, the database is touched at
// most once an hour.
//
// Metric names keep their ghc_ prefix so existing dashboards keep working.
// The catalog and sync series (speakers, sessions, companies, plan items,
// last sync) were dropped with the sync in devlog Phase 45; the contact,
// note and follow-up series replaced them as the numbers that matter now.
const CACHE_MS = Number(process.env.METRICS_CACHE_MS ?? 60 * 60 * 1000);

export async function GET(req: Request) {
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const authed = requireAdmin(req) || (Boolean(bearer) && bearer === process.env.ADMIN_TOKEN);
  if (!authed) return jsonError(401, "Unauthorized");

  const { value: snapshot, ageMs } = await cached("metrics", CACHE_MS, async () => {
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [attendees, verified, contacts, interactions, followUpsOpen, followUpsDone, files, events] = await Promise.all([
      prisma.attendee.count(),
      prisma.attendee.count({ where: { emailVerified: true } }),
      prisma.contact.count(),
      prisma.interaction.count(),
      prisma.followUp.count({ where: { status: "open" } }),
      prisma.followUp.count({ where: { status: "done" } }),
      prisma.storedFile.count(),
      prisma.appEvent.groupBy({ by: ["name"], _count: true, where: { createdAt: { gte: dayAgo } } }),
    ]);
    return {
      attendees,
      verified,
      contacts,
      interactions,
      followUpsOpen,
      followUpsDone,
      files,
      events: events.map((e) => ({ name: e.name, count: e._count })),
    };
  });

  const { attendees, verified, contacts, interactions, followUpsOpen, followUpsDone, files, events } = snapshot;

  const lines = [
    "# HELP ghc_attendees_total Total attendee profiles",
    "# TYPE ghc_attendees_total gauge",
    `ghc_attendees_total ${attendees}`,
    "# TYPE ghc_attendees_verified gauge",
    `ghc_attendees_verified ${verified}`,
    "# HELP ghc_contacts_total People saved across all owners' My people lists",
    "# TYPE ghc_contacts_total gauge",
    `ghc_contacts_total ${contacts}`,
    "# TYPE ghc_interactions_total gauge",
    `ghc_interactions_total ${interactions}`,
    "# HELP ghc_followups Follow-ups by status",
    "# TYPE ghc_followups gauge",
    `ghc_followups{status="open"} ${followUpsOpen}`,
    `ghc_followups{status="done"} ${followUpsDone}`,
    "# TYPE ghc_files_total gauge",
    `ghc_files_total ${files}`,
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
