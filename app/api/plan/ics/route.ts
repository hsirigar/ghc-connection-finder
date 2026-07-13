import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { track } from "@/lib/track";

// Calendar export: planner sessions as an .ics file that opens in Google/
// Apple/Outlook calendars. Times are emitted as floating local time (no
// timezone id): the catalog publishes venue-local times, which is exactly
// what an attendee's calendar should show during the event.

function icsEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

// Session times look like "Tuesday 2026-10-27 04:00 PM - 06:00 PM" (built in
// lib/sync.ts; the end part is present when the catalog publishes it).
function parseSessionTime(t: string | null): { start: string; end: string } | null {
  if (!t) return null;
  const m = t.match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)(?:\s*-\s*(\d{1,2}):(\d{2})\s*(AM|PM))?/i);
  if (!m) return null;
  const [, y, mo, d, hh, mm, ap, eh, em, eap] = m;
  const pad = (n: number) => String(n).padStart(2, "0");
  const to24 = (h: string, ampm: string) => (Number(h) % 12) + (ampm.toUpperCase() === "PM" ? 12 : 0);

  const startHour = to24(hh, ap);
  const start = `${y}${mo}${d}T${pad(startHour)}${mm}00`;
  // Real end time when published; 60-minute default otherwise.
  const end = eh
    ? `${y}${mo}${d}T${pad(to24(eh, eap))}${em}00`
    : `${y}${mo}${d}T${pad((startHour + 1) % 24)}${mm}00`;
  return { start, end };
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(400, "Missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me) return jsonError(404, "Profile not found");

  const items = await prisma.planItem.findMany({ where: { attendeeId: me.id, entityType: "session" } });
  const sessions = await prisma.session.findMany({
    where: { id: { in: items.map((i) => i.entityId!).filter(Boolean) } },
    include: { speaker: true },
  });

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GHC Connection Finder//EN",
    "CALSCALE:GREGORIAN",
  ];
  let exported = 0;
  for (const s of sessions) {
    const time = parseSessionTime(s.sessionTime);
    if (!time) continue; // no scheduled time published yet
    exported++;
    lines.push(
      "BEGIN:VEVENT",
      `UID:ghc-${s.id}@ghc-connection-finder`,
      `DTSTART:${time.start}`,
      `DTEND:${time.end}`,
      `SUMMARY:${icsEscape(s.sessionTitle)}`,
      `LOCATION:${icsEscape(s.sessionLocation ?? "TBD")}`,
      `DESCRIPTION:${icsEscape(`${s.sessionType} by ${s.speaker.name}. Added from your GHC Connection Finder plan.`)}`,
      "END:VEVENT"
    );
  }
  lines.push("END:VCALENDAR");
  track("ics_exported", { sessions: exported });

  return new Response(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="ghc-plan.ics"',
    },
  });
}
