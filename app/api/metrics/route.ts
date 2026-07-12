import { prisma } from "@/lib/db";
import { jsonError, requireAdmin } from "@/lib/api";

// Prometheus-format metrics for a Grafana (Cloud) dashboard or any scraper.
// Auth: x-admin-token header / ?adminToken= (same secret as /admin), or
// Authorization: Bearer <ADMIN_TOKEN> for scrapers that only speak Bearer.
export async function GET(req: Request) {
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const authed = requireAdmin(req) || (Boolean(bearer) && bearer === process.env.ADMIN_TOKEN);
  if (!authed) return jsonError(401, "Unauthorized");

  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [attendees, verified, speakers, sessions, sessionsWithAbstract, companies, planItems, files, events, lastSync] =
    await Promise.all([
      prisma.attendee.count(),
      prisma.attendee.count({ where: { emailVerified: true } }),
      prisma.speaker.count(),
      prisma.session.count(),
      prisma.session.count({ where: { NOT: { sessionAbstract: "" } } }),
      prisma.company.count(),
      prisma.planItem.count(),
      prisma.storedFile.count(),
      prisma.appEvent.groupBy({ by: ["name"], _count: true, where: { createdAt: { gte: dayAgo } } }),
      prisma.meta.findUnique({ where: { key: "last_ghc_sync" } }),
    ]);

  const lastSyncTs = lastSync ? Math.floor(Date.parse(lastSync.value) / 1000) : 0;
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
    "# HELP ghc_last_sync_timestamp_seconds Unix time of the last catalog sync",
    "# TYPE ghc_last_sync_timestamp_seconds gauge",
    `ghc_last_sync_timestamp_seconds ${lastSyncTs}`,
    "# HELP ghc_events_24h App events in the last 24 hours by name",
    "# TYPE ghc_events_24h gauge",
    ...events.map((e) => `ghc_events_24h{name="${e.name}"} ${e._count}`),
  ];
  return new Response(lines.join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; version=0.0.4; charset=utf-8" },
  });
}
