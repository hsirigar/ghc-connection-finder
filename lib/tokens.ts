import { randomBytes, randomInt, timingSafeEqual } from "crypto";

// Every bearer credential in this app is generated here.
//
// Why this file exists: these values used to be Prisma `cuid()` defaults.
// A cuid is designed to be collision-resistant and roughly sortable, not
// unguessable: it embeds a millisecond timestamp, a per-process counter, and
// a short fingerprint, so its real entropy is far below its 25-character
// appearance. That is fine for a row id and wrong for a credential, and in
// this app the access token IS the account (no passwords required anywhere).
// The schema deliberately has no default on these columns, so a create that
// forgets to pass one fails to compile rather than silently minting a weak
// token.

/** Account/session credential: 32 random bytes, URL-safe. */
export function newAccessToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Public QR-card slug. Shorter than an access token because it rides in a URL
 * that gets encoded into a QR code (shorter string = coarser, more scannable
 * QR), but 16 random bytes is still 128 bits: unguessable, and the card behind
 * it is public by design anyway.
 */
export function newCardSlug(): string {
  return randomBytes(16).toString("base64url");
}

/** Single-use email-confirmation token (10-minute TTL enforced in code). */
export function newVerificationToken(): string {
  return randomBytes(32).toString("base64url");
}

// Unlock codes are typed in by hand, at a career fair, by someone whose other
// hand is holding a tote bag. Six characters from an alphabet with no
// look-alikes (no 0/O, 1/I/L, 2/Z, 5/S, 8/B) is ~1.07e9 combinations, which
// with a 15-minute expiry, a use cap, per-card scoping and rate limiting is
// far more than enough. Case-insensitive on entry.
const CODE_ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";
export const UNLOCK_CODE_LENGTH = 6;

export function newUnlockCode(): string {
  let out = "";
  for (let i = 0; i < UNLOCK_CODE_LENGTH; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

/** Normalize a hand-typed code: upper-case, strip spaces/dashes. */
export function normalizeUnlockCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Constant-time string compare for secrets (admin token, unlock codes). */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}
