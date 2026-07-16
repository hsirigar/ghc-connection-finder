import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { datedLabel, fullReport } from "@/lib/relationshipAI";
import { track } from "@/lib/track";

// Organized full report: everything the owner has on this person (bio /
// LinkedIn-PDF text, dated notes, follow-ups) assembled into one structured
// plain-text document. Cached until a new note or bio import invalidates it.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me) return jsonError(401, "Invalid or missing token");
  const contact = await prisma.contact.findFirst({
    where: { id, attendeeId: me.id },
    include: { interactions: { orderBy: { createdAt: "asc" } }, followUps: true },
  });
  if (!contact) return jsonError(404, "Not found");

  if (contact.report) return NextResponse.json({ ok: true, report: contact.report, cached: true });
  if (!contact.bio && contact.interactions.length === 0)
    return jsonError(400, "Add a note or import their LinkedIn PDF first, so there's something to report on.");

  const report = await fullReport(
    me,
    contact,
    contact.interactions.map((i) => `[${datedLabel(i.createdAt)}] ${i.rawText}`),
    contact.followUps
  );
  if (!report) return jsonError(502, "Could not generate the report right now.");
  await prisma.contact.update({ where: { id }, data: { report } });
  track("report_generated", {});
  return NextResponse.json({ ok: true, report });
}
