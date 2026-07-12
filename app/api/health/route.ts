import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

// Uptime/monitoring endpoint (point a free pinger like UptimeRobot at it).
// 200 = app up and database reachable; includes sync freshness so a silently
// dead weekly job is visible.
export async function GET() {
  try {
    const [attendees, lastSync] = await Promise.all([
      prisma.attendee.count(),
      prisma.meta.findUnique({ where: { key: "last_ghc_sync" } }),
    ]);
    const lastSyncAt = lastSync ? Date.parse(lastSync.value) : null;
    const syncAgeDays = lastSyncAt ? (Date.now() - lastSyncAt) / 86_400_000 : null;
    return NextResponse.json({
      ok: true,
      db: "up",
      attendees,
      lastSyncAt: lastSync?.value ?? null,
      syncStale: syncAgeDays === null ? true : syncAgeDays > 9,
    });
  } catch {
    return NextResponse.json({ ok: false, db: "down" }, { status: 500 });
  }
}
