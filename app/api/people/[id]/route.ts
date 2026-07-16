import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import { ROLE_OPTIONS } from "@/lib/people";
import { fromJson } from "@/lib/serialize";

// A single contact: full timeline + follow-ups. Owner-scoped.

async function ownedContact(req: Request, id: string) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return null;
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me) return null;
  const contact = await prisma.contact.findFirst({ where: { id, attendeeId: me.id } });
  return contact ? { me, contact } : null;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const owned = await ownedContact(req, id);
  if (!owned) return jsonError(404, "Not found");

  const [interactions, followUps] = await Promise.all([
    prisma.interaction.findMany({ where: { contactId: id }, orderBy: { createdAt: "desc" } }),
    prisma.followUp.findMany({ where: { contactId: id }, orderBy: { createdAt: "desc" } }),
  ]);
  const c = owned.contact;

  return NextResponse.json({
    contact: {
      id: c.id,
      name: c.name,
      company: c.company,
      roleLabel: c.roleLabel,
      linkedinUrl: c.linkedinUrl,
      otherLinks: fromJson(c.otherLinks),
      eventName: c.eventName,
      bio: c.bio,
      recallSummary: c.recallSummary,
      report: c.report,
    },
    interactions: interactions.map((i) => {
      let structured = null;
      try {
        structured = i.structured ? JSON.parse(i.structured) : null;
      } catch {
        structured = null;
      }
      return { id: i.id, kind: i.kind, rawText: i.rawText, structured, createdAt: i.createdAt };
    }),
    followUps: followUps.map((f) => ({
      id: f.id,
      reason: f.reason,
      channel: f.channel,
      draftMessage: f.draftMessage,
      dueAt: f.dueAt,
      status: f.status,
    })),
  });
}

const patchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  company: z.string().trim().max(120).nullable().optional(),
  roleLabel: z.enum(ROLE_OPTIONS).nullable().optional(),
  linkedinUrl: z.string().trim().max(300).nullable().optional(),
  bio: z.string().trim().max(100000).nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const owned = await ownedContact(req, id);
  if (!owned) return jsonError(404, "Not found");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));
  await prisma.contact.update({ where: { id }, data: parsed.data });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const owned = await ownedContact(req, id);
  if (!owned) return jsonError(404, "Not found");
  await prisma.contact.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
