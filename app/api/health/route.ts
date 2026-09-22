import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { cached } from "@/lib/cache";
import { SYNC_ATTEMPT_KEY, SYNC_STATUS_KEY, SYNC_SUCCESS_KEY, describeAnomaly, type SyncAnomaly } from "@/lib/sync";

// Uptime/monitoring endpoint (point a free pinger like UptimeRobot at it).
// 200 = app up and database reachable.
//
// Two modes, because a monitor that polls faster than Neon's ~5 minute
// suspend window keeps the database awake around the clock and spends the
// month's compute allowance on nothing but being watched (that is exactly how
// production went down in September 2026):
//   - `?shallow=1` answers from process state alone and never touches
//     Postgres. For a frequent liveness ping. Note that a truly static asset
//     such as /manifest.webmanifest is cheaper still and is what should keep
//     the Render instance warm.
//   - the default deep check is served from an in-process cache for
//     HEALTH_CACHE_MS (default 15 minutes, comfortably past the suspend
//     window), so however often it is polled, the database sees at most one
//     burst of queries per window. `cachedAgeMs` in the response says how old
//     the numbers are; `fresh` says whether this call did the querying.
//
// Freshness is measured against the last *successful* sync, not the last
// attempt. The difference matters: a run that fetched an empty catalog used to
// stamp the attempt key and report syncStale:false, so the dashboard stayed
// green while the data stopped arriving. Catalog counts are included so a
// frozen directory is visible in the same response.

// Long enough that a 5-minute pinger cannot hold the compute open, short
// enough that an outage is noticed within a quarter hour.
const CACHE_MS = Number(process.env.HEALTH_CACHE_MS ?? 15 * 60 * 1000);

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("shallow") === "1") {
    return NextResponse.json({ ok: true, mode: "shallow", db: "not checked", uptimeSec: Math.round(process.uptime()) });
  }

  try {
    const { value, fresh, ageMs } = await cached("health", CACHE_MS, async () => {
      const [attendees, speakers, sessions, companies, lastAttempt, lastSuccess, status] = await Promise.all([
        prisma.attendee.count(),
        prisma.speaker.count(),
        prisma.session.count(),
        prisma.company.count(),
        prisma.meta.findUnique({ where: { key: SYNC_ATTEMPT_KEY } }),
        prisma.meta.findUnique({ where: { key: SYNC_SUCCESS_KEY } }),
        prisma.meta.findUnique({ where: { key: SYNC_STATUS_KEY } }),
      ]);

      let lastSyncOk: boolean | null = null;
      let anomalies: string[] = [];
      try {
        if (status) {
          const parsed = JSON.parse(status.value) as { ok?: boolean; anomalies?: SyncAnomaly[] };
          lastSyncOk = parsed.ok ?? null;
          anomalies = (parsed.anomalies ?? []).map(describeAnomaly);
        }
      } catch {
        // A malformed status row should never take the health endpoint down.
        lastSyncOk = null;
      }

      const successAt = lastSuccess ? Date.parse(lastSuccess.value) : null;
      const successAgeDays = successAt ? (Date.now() - successAt) / 86_400_000 : null;

      return {
        ok: true,
        db: "up",
        attendees,
        catalog: { speakers, sessions, companies },
        lastSyncAt: lastAttempt?.value ?? null,
        lastSuccessfulSyncAt: lastSuccess?.value ?? null,
        lastSyncOk,
        // Pre-existing deployments have no success stamp yet; fall back to the
        // attempt stamp once rather than reporting a false alarm on first deploy.
        syncStale: successAgeDays === null ? lastAttempt === null || lastSyncOk === false : successAgeDays > 9,
        syncAnomalies: anomalies,
      };
    });
    return NextResponse.json({ ...value, fresh, cachedAgeMs: ageMs });
  } catch {
    return NextResponse.json({ ok: false, db: "down" }, { status: 500 });
  }
}
