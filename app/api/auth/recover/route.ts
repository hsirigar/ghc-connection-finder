import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { dbUnavailable, isDbUnreachable, jsonError } from "@/lib/api";
import { sendEmail } from "@/lib/email";
import { checkAndLogSubmission } from "@/lib/ratelimit";
import { track } from "@/lib/track";
import { baseUrl } from "@/lib/verification";

const schema = z.object({ email: z.string().trim().toLowerCase().email() });

// POST /api/auth/recover: emails the account's access link (which also lets
// the owner set a new password from /me). Response is identical whether or
// not the email exists.
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, "Enter a valid email address");
  const { email } = parsed.data;

  // As in /api/auth/login: an unreachable database must answer 503 with a
  // message, not an empty 500 that the page renders as a network error.
  try {
    const rl = await checkAndLogSubmission(req, email, "attendee");
    if (!rl.allowed) return jsonError(429, rl.reason!);

    const attendee = await prisma.attendee.findFirst({ where: { realEmail: email, emailVerified: true } });
    if (attendee) {
      const link = `${baseUrl()}/matches/${attendee.accessToken}`;
      await sendEmail({
        to: email,
        subject: "Your GHC Connection Finder access link",
        text: `Here is your personal access link:\n${link}\n\nFrom there you can view matches, your plan, your QR card, and set a new password under "View / edit my answers".\n\nIf you didn't request this, you can ignore this email.`,
        html: `<p>Here is your personal access link:</p><p><a href="${link}">${link}</a></p><p>From there you can view matches, your plan, your QR card, and set a new password under "View / edit my answers".</p><p>If you didn't request this, you can ignore this email.</p>`,
      });
      track("recover_link_sent", { attendeeId: attendee.id });
    }

    return NextResponse.json({
      ok: true,
      message: "If that email has a verified account, your access link is on its way to it.",
    });
  } catch (e) {
    if (isDbUnreachable(e)) return dbUnavailable();
    throw e;
  }
}
