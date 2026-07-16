import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import { attendeeColumnsFromInput } from "@/lib/attendeeData";
import { computeMatchesForAttendee } from "@/lib/matching";
import { attendeeEditSchema } from "@/lib/validation";

// Self-service endpoints for an attendee's own profile. Possession of the
// access token (delivered via verified email) is the ownership proof.

// GET /api/me?token= - the attendee's own answers, for the edit form. This is
// the ONLY place questionnaire answers leave the server, and only to their owner.
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(400, "Missing token");
  const a = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!a) return jsonError(404, "Profile not found");
  return NextResponse.json({
    name: a.name,
    linkedinUrl: a.linkedinUrl,
    contactVisible: a.contactVisible,
    roleType: a.roleType,
    eventRole: a.eventRole ?? "",
    careerStage: a.careerStage,
    topicsOfInterest: JSON.parse(a.topicsOfInterest),
    goals: JSON.parse(a.goals),
    freeTextGoal: a.freeTextGoal,
    rolesSeeking: a.rolesSeeking ? JSON.parse(a.rolesSeeking) : [],
    skillsToHighlight: a.skillsToHighlight ? JSON.parse(a.skillsToHighlight) : [],
    freeTextExtra: a.freeTextExtra ?? "",
    currentStatus: a.currentStatus ?? "",
    disciplines: JSON.parse(a.disciplines),
    organization: a.organization ?? "",
    gradDate: a.gradDate ?? "",
    experienceLevel: a.experienceLevel ?? "",
    successLooks: JSON.parse(a.successLooks),
    dreamHour: a.dreamHour ?? "",
    targetCompanies: JSON.parse(a.targetCompanies),
    convoTopics: JSON.parse(a.convoTopics),
    offerHelp: JSON.parse(a.offerHelp),
    wantHelp: JSON.parse(a.wantHelp),
    conversationStarter: a.conversationStarter ?? "",
    availability: a.availability ?? "",
    personality: a.personality ? JSON.parse(a.personality) : {},
  });
}

// PUT /api/me?token= - update answers. Email is not editable (it's the
// verified identity); everything else can change, then matches recompute.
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
  const parsed = attendeeEditSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));
  const a = parsed.data;

  // Shared column mapping incl. server-side derivations (lib/attendeeData.ts);
  // sets embedding null so answers re-embed and re-match.
  await prisma.attendee.update({ where: { id: attendee.id }, data: attendeeColumnsFromInput(a) });
  await computeMatchesForAttendee(attendee.id).catch((e) => console.error("[matching]", e));

  return NextResponse.json({ ok: true, message: "Answers updated. Your matches have been refreshed." });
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
