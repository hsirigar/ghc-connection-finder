import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/password";
import { track } from "@/lib/track";

const schema = z.object({
  token: z.string().min(1),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`).max(200),
});

// POST /api/auth/set-password: create or change the account password.
// Possession of the access token (from the verified-email link or a logged-in
// page) is the identity proof, so no old password is required.
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "Invalid input");

  const attendee = await prisma.attendee.findUnique({ where: { accessToken: parsed.data.token } });
  if (!attendee) return jsonError(404, "Profile not found");
  if (!attendee.emailVerified) return jsonError(400, "Verify your email first");

  await prisma.attendee.update({
    where: { id: attendee.id },
    data: { passwordHash: await hashPassword(parsed.data.password) },
  });
  track("password_set", { attendeeId: attendee.id });
  return NextResponse.json({ ok: true, message: "Password saved. You can now log in with your email anytime." });
}
