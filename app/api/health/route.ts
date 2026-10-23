import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { cached } from "@/lib/cache";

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
// The GHC catalog-sync freshness fields (lastSyncAt, syncStale, ...) were
// removed when the sync was stopped (devlog Phase 45): with no scheduled sync
// they could only ever report stale.

// Long enough that a 5-minute pinger cannot hold the compute open, short
// enough that an outage is noticed within a quarter hour.
const CACHE_MS = Number(process.env.HEALTH_CACHE_MS ?? 15 * 60 * 1000);

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("shallow") === "1") {
    return NextResponse.json({ ok: true, mode: "shallow", db: "not checked", uptimeSec: Math.round(process.uptime()) });
  }

  try {
    const { value, fresh, ageMs } = await cached("health", CACHE_MS, async () => {
      const [attendees, contacts] = await Promise.all([prisma.attendee.count(), prisma.contact.count()]);
      return { ok: true, db: "up", attendees, contacts };
    });
    return NextResponse.json({ ...value, fresh, cachedAgeMs: ageMs });
  } catch {
    return NextResponse.json({ ok: false, db: "down" }, { status: 500 });
  }
}
