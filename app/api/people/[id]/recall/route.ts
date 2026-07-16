import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { datedLabel, recallSummary } from "@/lib/relationshipAI";
import { track } from "@/lib/track";

// On-demand memory-refresher / conversation opener from a contact's whole
// history. Cached on the contact until a new interaction invalidates it.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me) return jsonError(401, "Invalid or missing token");
  const contact = await prisma.contact.findFirst({
    where: { id, attendeeId: me.id },
    include: { interactions: { orderBy: { createdAt: "asc" } } },
  });
  if (!contact) return jsonError(404, "Not found");

  if (contact.recallSummary) return NextResponse.json({ ok: true, summary: contact.recallSummary, cached: true });
  if (contact.interactions.length === 0) return jsonError(400, "Add a note first so there's something to recall.");

  const summary = await recallSummary(
    me,
    contact.name,
    contact.company,
    contact.roleLabel,
    contact.interactions.map((i) => `[${datedLabel(i.createdAt)}] ${i.rawText}`)
  );
  if (!summary) return jsonError(502, "Could not generate a summary right now.");
  await prisma.contact.update({ where: { id }, data: { recallSummary: summary } });
  track("recall_generated", {});
  return NextResponse.json({ ok: true, summary });
}
