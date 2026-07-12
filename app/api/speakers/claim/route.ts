import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { isLocalhost, jsonError, zodMessage } from "@/lib/api";
import { checkAndLogSubmission } from "@/lib/ratelimit";
import { issueVerification } from "@/lib/verification";

const claimSchema = z.object({
  speakerId: z.string().min(1),
  realEmail: z.string().trim().toLowerCase().email(),
  linkedinUrl: z
    .string()
    .trim()
    .transform((v) => (v.startsWith("http") ? v : `https://${v}`))
    .refine((v) => {
      try {
        return /(^|\.)linkedin\.com$/.test(new URL(v).hostname);
      } catch {
        return false;
      }
    }, "Must be a valid LinkedIn URL")
    .optional(),
});

// POST /api/speakers/claim - an existing (typically scraped/imported) speaker
// confirms "this is me" (spec §2: if found, select yourself and confirm
// identity - no duplicate created). Identity proof is the email verification
// link; a claim never flips a listing to verified by itself.
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = claimSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));
  const { speakerId, realEmail, linkedinUrl } = parsed.data;

  const speaker = await prisma.speaker.findUnique({ where: { id: speakerId } });
  if (!speaker) return jsonError(404, "Speaker not found");
  // Already claimed with a different address: don't allow hijacking; the
  // legitimate owner can be sorted out via the admin/moderation view.
  if (speaker.emailVerified && speaker.realEmail !== realEmail)
    return jsonError(409, "This listing is already claimed. If it's yours, contact the site admin.");

  const rl = await checkAndLogSubmission(req, realEmail, "speaker");
  if (!rl.allowed) return jsonError(429, rl.reason!);

  // Nothing is written to the listing yet: the claim data rides in the token
  // payload and is applied only when the confirmation link is clicked, so an
  // unverified claim can't deface a scraped listing.
  const { link, delivered } = await issueVerification("speaker", speakerId, realEmail, {
    realEmail,
    ...(linkedinUrl ? { linkedinUrl } : {}),
  });

  return NextResponse.json({
    ok: true,
    message:
      "Check your email (including spam) for a confirmation link. After you verify, a moderator reviews the claim (usually within a day) before any changes appear on the listing.",
    ...(isLocalhost() && !delivered ? { devVerifyUrl: link } : {}),
  });
}
