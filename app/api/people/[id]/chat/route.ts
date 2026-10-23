import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import { chatAboutContact, datedLabel } from "@/lib/relationshipAI";
import { track } from "@/lib/track";

// Per-contact chatbot: the owner asks questions about a saved person and the
// AI answers strictly from the saved data (bio, dated notes, follow-ups).
// Stateless: the client sends the running message history.

const schema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000) }))
    .min(1)
    .max(24),
});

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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));

  const context = [
    `Person: ${contact.name}${contact.company ? `, ${contact.company}` : ""}${contact.roleLabel ? ` (${contact.roleLabel})` : ""}${contact.eventName ? `, met at ${contact.eventName}` : ""}${contact.linkedinUrl ? `, LinkedIn: ${contact.linkedinUrl}` : ""}`,
    contact.bio ? `Background text (may be from a LinkedIn PDF):\n${contact.bio.slice(0, 15000)}` : "",
    contact.interactions.length > 0
      ? `Dated notes (oldest first):\n${contact.interactions.map((i) => `- [${datedLabel(i.createdAt)}] ${i.rawText}`).join("\n")}`
      : "No conversation notes yet.",
    contact.followUps.length > 0
      ? `Follow-ups: ${contact.followUps.map((f) => `"${f.reason}" [${f.status}${f.dueAt ? `, due ${f.dueAt.toISOString().slice(0, 10)}` : ""}]`).join("; ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const reply = await chatAboutContact(me, context, parsed.data.messages);
  if (!reply) return jsonError(502, "The assistant is unavailable right now.");
  track("contact_chat", {});
  return NextResponse.json({ ok: true, reply });
}
