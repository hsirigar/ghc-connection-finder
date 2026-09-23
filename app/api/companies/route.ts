import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { newAccessToken } from "@/lib/tokens";
import { isLocalhost, jsonError, zodMessage } from "@/lib/api";
import { fuzzySearch, LIKELY_DUPLICATE_SCORE } from "@/lib/fuzzy";
import { checkAndLogSubmission } from "@/lib/ratelimit";
import { toJson } from "@/lib/serialize";
import { companySchema } from "@/lib/validation";
import { issueVerification } from "@/lib/verification";

// POST /api/companies - "Add your company" (spec §2 option 3), with the same
// likely-duplicate guard as speakers.
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }

  const parsed = companySchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));
  const c = parsed.data;

  if (body.confirmNew !== true) {
    const all = await prisma.company.findMany();
    const dupes = fuzzySearch(c.name, all, (co) => [co.name], LIKELY_DUPLICATE_SCORE).slice(0, 3);
    if (dupes.length > 0) {
      return jsonError(409, "A similar company already exists. Did you mean one of these?", {
        duplicates: dupes.map((d) => ({ id: d.item.id, name: d.item.name, website: d.item.companyWebsite })),
      });
    }
  }

  const rl = await checkAndLogSubmission(req, c.realEmail, "company");
  if (!rl.allowed) return jsonError(429, rl.reason!);

  const company = await prisma.company.create({
    data: {
      accessToken: newAccessToken(),
      name: c.name,
      companyLinkedin: c.companyLinkedin,
      companyWebsite: c.companyWebsite,
      boothLocation: c.boothLocation ?? null,
      rolesHiring: toJson(c.rolesHiring),
      seniorityLevels: toJson(c.seniorityLevels),
      focusAreas: toJson(c.focusAreas),
      skillsSought: toJson(c.skillsSought),
      prepNotes: c.prepNotes ?? null,
      contactName: c.contactName,
      realEmail: c.realEmail,
      source: "self_added",
    },
  });

  const { link, delivered } = await issueVerification("company", company.id, c.realEmail);

  return NextResponse.json({
    ok: true,
    message: "Check your email (including spam) for a confirmation link. Your listing goes live once verified.",
    ...(isLocalhost() && !delivered ? { devVerifyUrl: link } : {}),
  });
}
