import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import { prepFromBio } from "@/lib/relationshipAI";
import { track } from "@/lib/track";

// Prep talking points from a bio the owner PASTES (never scraped from
// LinkedIn — see MEMORY-LAYER-SPEC.md §2). The bio is saved on the contact.
const schema = z.object({ bio: z.string().trim().min(1).max(100000) });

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

  await prisma.contact.update({ where: { id }, data: { bio: parsed.data.bio } });
  const points = await prepFromBio(me, contact.name, parsed.data.bio);
  if (!points) return jsonError(502, "Could not generate talking points right now.");
  track("prep_generated", {});
  return NextResponse.json({ ok: true, points });
}
