import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { isLocalhost, jsonError, zodMessage } from "@/lib/api";
import { checkAndLogSubmission } from "@/lib/ratelimit";
import { issueVerification } from "@/lib/verification";

const claimSchema = z.object({
  companyId: z.string().min(1),
  contactName: z.string().trim().min(1).max(120),
  realEmail: z.string().trim().toLowerCase().email(),
});

// POST /api/companies/claim - same pattern as the speaker claim (spec §2).
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = claimSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));
  const { companyId, contactName, realEmail } = parsed.data;

  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) return jsonError(404, "Company not found");
  if (company.emailVerified && company.realEmail !== realEmail)
    return jsonError(409, "This listing is already claimed. If it's yours, contact the site admin.");

  const rl = await checkAndLogSubmission(req, realEmail, "company");
  if (!rl.allowed) return jsonError(429, rl.reason!);

  // Claim data is applied only when the confirmation link is clicked (rides
  // in the token payload), so an unverified claim can't deface a listing.
  const { link, delivered } = await issueVerification("company", companyId, realEmail, { contactName, realEmail });

  return NextResponse.json({
    ok: true,
    message: "Check your email (including spam) for a confirmation link to finish claiming this listing.",
    ...(isLocalhost() && !delivered ? { devVerifyUrl: link } : {}),
  });
}
