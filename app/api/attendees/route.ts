import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { newAccessToken, newCardSlug } from "@/lib/tokens";
import { isLocalhost, jsonError, zodMessage } from "@/lib/api";
import { attendeeColumnsFromInput } from "@/lib/attendeeData";
import { checkAndLogSubmission } from "@/lib/ratelimit";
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

  // Shared column mapping incl. server-side derivations (lib/attendeeData.ts).
  const data = attendeeColumnsFromInput(a);

  // Re-submission with an email we already hold does NOT touch the stored
  // profile. It used to: the row was overwritten in place and its
  // emailVerified flag cleared, which meant anyone who knew a registered
  // address could wipe that person's answers, replace their name and
  // LinkedIn URL, and drop them out of the directory and everyone's matches,
  // all without proving anything. The confirmation link went to the real
  // owner, so the attacker gained no access, but the damage landed first and
  // needed no authentication at all.
  //
  // Instead the new answers ride along in the verification token's payload
  // and are applied only when the link in the owner's inbox is clicked. This
  // is the same deferral the speaker claim flow has always used; attendees
  // just never got it. A legitimate owner editing their own answers sees no
  // difference beyond having to confirm, which they were already doing.
  const existing = await prisma.attendee.findFirst({ where: { realEmail: a.realEmail } });
  const attendeeId = existing
    ? existing.id
    : (
        await prisma.attendee.create({
          data: { ...data, realEmail: a.realEmail, accessToken: newAccessToken(), cardSlug: newCardSlug(), docsCardSlug: newCardSlug() },
        })
      ).id;

  const { link, delivered } = await issueVerification(
    "attendee",
    attendeeId,
    a.realEmail,
    existing ? data : undefined
  );
  track(existing ? "attendee_resubmitted" : "attendee_created", { attendeeId });

  // Deliberately identical whether or not the email was already registered:
  // an `updated` flag here told anyone who asked which addresses have
  // accounts (SECURITY.md finding 4). No client ever read it.
  return NextResponse.json({
    ok: true,
    message: "Check your email (including spam) for a confirmation link. Your matches unlock once you verify.",
    // Local development convenience only: never exposed in production.
    ...(isLocalhost() && !delivered ? { devVerifyUrl: link } : {}),
  });
}
