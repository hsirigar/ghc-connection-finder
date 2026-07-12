import { createHash } from "crypto";
import { prisma } from "./db";

// DB-backed rate limiting (spec §6). A SQLite table beats an in-memory map
// here because it survives restarts and works if the app ever runs with more
// than one process. IPs and emails are stored only as SHA-256 hashes so the
// ledger itself never holds PII (spec §7).

const WINDOW_MS = 60 * 60 * 1000; // 1 hour
const MAX_PER_IP = 10;
const MAX_PER_EMAIL = 3;

export function sha256(v: string): string {
  return createHash("sha256").update(v.trim().toLowerCase()).digest("hex");
}

export function clientIp(req: Request): string {
  // Behind a proxy/host platform the client IP arrives in x-forwarded-for.
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd ? fwd.split(",")[0].trim() : "") || "unknown";
}

export async function checkAndLogSubmission(
  req: Request,
  email: string,
  kind: "attendee" | "speaker" | "company"
): Promise<{ allowed: boolean; reason?: string }> {
  const ipHash = sha256(clientIp(req));
  const emailHash = sha256(email);
  const since = new Date(Date.now() - WINDOW_MS);

  // Login attempts live in the same table under kind "login" with their own
  // caps (see /api/auth/login); they must not consume submission quota.
  const [ipCount, emailCount] = await Promise.all([
    prisma.submissionLog.count({ where: { ipHash, kind: { not: "login" }, createdAt: { gte: since } } }),
    prisma.submissionLog.count({ where: { emailHash, kind: { not: "login" }, createdAt: { gte: since } } }),
  ]);

  if (ipCount >= MAX_PER_IP) return { allowed: false, reason: "Too many submissions from this network. Try again later." };
  if (emailCount >= MAX_PER_EMAIL) return { allowed: false, reason: "Too many submissions for this email. Try again later." };

  await prisma.submissionLog.create({ data: { ipHash, emailHash, kind } });
  return { allowed: true };
}
