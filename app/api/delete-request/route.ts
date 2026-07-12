import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { checkAndLogSubmission } from "@/lib/ratelimit";
import { issueDeletion } from "@/lib/verification";

const schema = z.object({ email: z.string().trim().toLowerCase().email() });

// POST /api/delete-request - self-serve data deletion (spec §7). A
// confirmation link goes to the email on file; the response is identical
// whether or not the email exists, to avoid enumeration.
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

  const rl = await checkAndLogSubmission(req, email, "attendee");
  if (!rl.allowed) return jsonError(429, rl.reason!);

  const [attendees, speakers, companies] = await Promise.all([
    prisma.attendee.findMany({ where: { realEmail: email } }),
    prisma.speaker.findMany({ where: { realEmail: email } }),
    prisma.company.findMany({ where: { realEmail: email } }),
  ]);
  for (const a of attendees) await issueDeletion("attendee", a.id, email);
  for (const s of speakers) await issueDeletion("speaker", s.id, email);
  for (const c of companies) await issueDeletion("company", c.id, email);

  return NextResponse.json({
    ok: true,
    message: "If that email has data here, a deletion confirmation link has been sent to it.",
  });
}
