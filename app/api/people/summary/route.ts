import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { eventNarrative } from "@/lib/relationshipAI";

// Per-event debrief: role counts, how many are un-followed-up, recurring
// themes, and a short LLM narrative to help spend the rest of the event well.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me) return jsonError(401, "Invalid or missing token");

  // No event asked for: debrief the one you were most recently active at.
  let eventName = url.searchParams.get("event") ?? "";
  if (!eventName) {
    const latest = await prisma.contact.findFirst({
      where: { attendeeId: me.id, NOT: { eventName: "" } },
      orderBy: { updatedAt: "desc" },
      select: { eventName: true },
    });
    eventName = latest?.eventName ?? "";
  }
  if (!eventName) return NextResponse.json({ eventName, total: 0, roleCounts: {}, notFollowedUp: 0, topThemes: [], narrative: null });

  const contacts = await prisma.contact.findMany({
    where: { attendeeId: me.id, eventName },
    include: { interactions: true, followUps: true },
  });

  const roleCounts: Record<string, number> = {};
  const themeCounts: Record<string, number> = {};
  let notFollowedUp = 0;
  for (const c of contacts) {
    roleCounts[c.roleLabel || "other"] = (roleCounts[c.roleLabel || "other"] ?? 0) + 1;
    if (!c.followUps.some((f) => f.status === "done")) notFollowedUp++;
    for (const i of c.interactions) {
      try {
        const s = i.structured ? JSON.parse(i.structured) : null;
        for (const t of s?.topics ?? []) themeCounts[String(t).toLowerCase()] = (themeCounts[String(t).toLowerCase()] ?? 0) + 1;
      } catch {
        // ignore malformed
      }
    }
  }
  const topThemes = Object.entries(themeCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([t]) => t);

  const narrative =
    contacts.length > 0 ? await eventNarrative(eventName, roleCounts, notFollowedUp, topThemes) : null;

  return NextResponse.json({
    eventName,
    total: contacts.length,
    roleCounts,
    notFollowedUp,
    topThemes,
    narrative,
  });
}
