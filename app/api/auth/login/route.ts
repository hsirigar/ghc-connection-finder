import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { dbUnavailable, isDbUnreachable, jsonError } from "@/lib/api";
import { verifyPassword } from "@/lib/password";
import { clientIp, sha256 } from "@/lib/ratelimit";
import { track } from "@/lib/track";

const schema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

// Login attempts are throttled per IP and per email over a 15-minute window
// (stored as hashes, like all rate-limit data).
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 20;
const MAX_PER_EMAIL = 8;

// POST /api/auth/login: email + password -> the account's access token. The
// response is identical for unknown email, no password set, and wrong
// password, so accounts can't be enumerated.
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, "Enter your email and password");
  const { email, password } = parsed.data;

  const ipHash = sha256(clientIp(req));
  const emailHash = sha256(email);
  const since = new Date(Date.now() - WINDOW_MS);

  // Every database call below is inside the try: when the database is
  // unreachable the caller gets a 503 that says so, rather than an empty 500
  // that the login page can only describe as a network error.
  try {
    const [ipCount, emailCount] = await Promise.all([
      prisma.submissionLog.count({ where: { ipHash, kind: "login", createdAt: { gte: since } } }),
      prisma.submissionLog.count({ where: { emailHash, kind: "login", createdAt: { gte: since } } }),
    ]);
    if (ipCount >= MAX_PER_IP || emailCount >= MAX_PER_EMAIL) {
      return jsonError(429, "Too many attempts. Try again in a few minutes.");
    }
    await prisma.submissionLog.create({ data: { ipHash, emailHash, kind: "login" } });

    const attendee = await prisma.attendee.findFirst({ where: { realEmail: email } });
    const ok =
      attendee !== null &&
      attendee.emailVerified &&
      attendee.passwordHash !== null &&
      (await verifyPassword(password, attendee.passwordHash));

    if (!ok) return jsonError(401, "Email or password is incorrect.");

    track("login", { attendeeId: attendee!.id });
    return NextResponse.json({ ok: true, accessToken: attendee!.accessToken });
  } catch (e) {
    if (isDbUnreachable(e)) return dbUnavailable();
    throw e;
  }
}
