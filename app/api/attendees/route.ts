import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isLocalhost, jsonError, zodMessage } from "@/lib/api";
import { checkAndLogSubmission } from "@/lib/ratelimit";
import { toJson } from "@/lib/serialize";
import { track } from "@/lib/track";
import { attendeeSchema } from "@/lib/validation";
import { issueVerification } from "@/lib/verification";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }

  const parsed = attendeeSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));
  const a = parsed.data;

  const rl = await checkAndLogSubmission(req, a.realEmail, "attendee");
  if (!rl.allowed) return jsonError(429, rl.reason!);

  const data = {
    name: a.name,
    linkedinUrl: a.linkedinUrl,
    contactVisible: a.contactVisible,
    roleType: a.roleType ?? null,
    eventRole: a.eventRole,
    careerStage: a.careerStage ?? null,
    topicsOfInterest: toJson(a.topicsOfInterest),
    goals: toJson(a.goals),
    freeTextGoal: a.freeTextGoal,
    rolesSeeking: a.rolesSeeking ? toJson(a.rolesSeeking) : null,
    skillsToHighlight: a.skillsToHighlight ? toJson(a.skillsToHighlight) : null,
    targetSeniority: a.targetSeniority ?? null,
    freeTextExtra: a.freeTextExtra ?? null,
    // Profile text changed (or is new) -> embedding must be recomputed.
    embedding: null,
  };

  // Re-submission with the same email updates the existing profile instead of
  // creating a duplicate (also resets verification, since content changed).
  const existing = await prisma.attendee.findFirst({ where: { realEmail: a.realEmail } });
  const attendee = existing
    ? await prisma.attendee.update({ where: { id: existing.id }, data: { ...data, emailVerified: false } })
    : await prisma.attendee.create({ data: { ...data, realEmail: a.realEmail } });

  const { link, delivered } = await issueVerification("attendee", attendee.id, a.realEmail);
  track(existing ? "attendee_resubmitted" : "attendee_created", { attendeeId: attendee.id });

  return NextResponse.json({
    ok: true,
    updated: Boolean(existing),
    message: "Check your email (including spam) for a confirmation link. Your matches unlock once you verify.",
    // Local development convenience only: never exposed in production.
    ...(isLocalhost() && !delivered ? { devVerifyUrl: link } : {}),
  });
}
