import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import { profileColumns, refreshOwnerEmbedding } from "@/lib/people";
import { fromJson } from "@/lib/serialize";
import { profileSchema } from "@/lib/validation";

// Self-service endpoints for an attendee's own profile. Possession of the
// access token (delivered via verified email) is the ownership proof.

// GET /api/me?token= - the owner's own profile, for the edit form. This is
// the ONLY place these answers leave the server, and only to their owner.
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(400, "Missing token");
  const a = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!a) return jsonError(404, "Profile not found");
  return NextResponse.json({
    name: a.name,
    linkedinUrl: a.linkedinUrl,
    organization: a.organization ?? "",
    freeTextGoal: a.freeTextGoal,
    topicsOfInterest: fromJson(a.topicsOfInterest),
    skillsToHighlight: fromJson(a.skillsToHighlight),
  });
}

// PUT /api/me?token= - update answers. Email is not editable (it's the
// verified identity); everything else can change.
export async function PUT(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(400, "Missing token");
  const attendee = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!attendee) return jsonError(404, "Profile not found");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));

  await prisma.attendee.update({ where: { id: attendee.id }, data: profileColumns(parsed.data) });
  // Feeds the "who to follow up with first" sort on My people.
  await refreshOwnerEmbedding(attendee.id).catch((e) => console.error("[people]", e));

  return NextResponse.json({ ok: true, message: "Profile saved." });
}

// DELETE /api/me?token= - immediate self-deletion (spec §7).
export async function DELETE(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(400, "Missing token");

  const attendee = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!attendee) return jsonError(404, "Profile not found");

  await prisma.attendee.delete({ where: { id: attendee.id } });
  return NextResponse.json({ ok: true, message: "Your data has been deleted." });
}
