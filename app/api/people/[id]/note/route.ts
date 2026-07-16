import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import { refreshContactEmbedding } from "@/lib/people";
import { structureNote } from "@/lib/relationshipAI";
import { track } from "@/lib/track";

// Add an interaction (typed note or dictation transcript) to a contact. The
// note is stored immediately; AI structuring + a follow-up suggestion happen
// synchronously so the response can show them (fast enough on Groq).

const schema = z.object({
  rawText: z.string().trim().min(1).max(4000),
  kind: z.enum(["met", "coffee", "referral", "intro", "message", "note", "other"]).default("note"),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me) return jsonError(401, "Invalid or missing token");
  const contact = await prisma.contact.findFirst({ where: { id, attendeeId: me.id } });
  if (!contact) return jsonError(404, "Not found");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));

  const structured = await structureNote(me, contact.name, parsed.data.rawText);
  const interaction = await prisma.interaction.create({
    data: {
      contactId: id,
      kind: parsed.data.kind,
      eventName: contact.eventName,
      rawText: parsed.data.rawText,
      structured: structured ? JSON.stringify(structured) : null,
    },
  });

  // Adding a note invalidates the cached recall and refreshes the embedding.
  await prisma.contact.update({ where: { id }, data: { recallSummary: null, report: null } });
  await refreshContactEmbedding(id).catch(() => {});

  // Turn a suggested follow-up into a task.
  if (structured?.suggestedFollowUp) {
    const s = structured.suggestedFollowUp;
    await prisma.followUp.create({
      data: {
        contactId: id,
        attendeeId: me.id,
        reason: s.when ? `${structured.commitments[0] ?? "Follow up"} (${s.when})` : structured.commitments[0] ?? "Follow up",
        channel: s.channel ?? "",
        draftMessage: s.draftMessage ?? "",
        dueAt: s.dueAt ? new Date(s.dueAt) : null,
      },
    });
  }

  track("interaction_added", { hasAi: Boolean(structured) });
  return NextResponse.json({
    ok: true,
    interaction: {
      id: interaction.id,
      kind: interaction.kind,
      rawText: interaction.rawText,
      structured,
      createdAt: interaction.createdAt,
    },
  });
}
