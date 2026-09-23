import { prisma } from "./db";
import { sha256 } from "./ratelimit";
import { newUnlockCode, normalizeUnlockCode, safeEqual } from "./tokens";

// Selective sharing for QR-card documents.
//
// The problem this solves: a QR card is meant to be handed to strangers, but
// a resume is not. Everyone who scans should get the links; only the people
// you decide, in the moment, should get the documents.
//
// The model: every card item carries a visibility.
//   public  - on the card for anyone who scans (the default for links)
//   unlock  - listed on the card but locked, released only by a live grant
//             (the default for documents)
//   private - not on the card at all; kept for sending later
//
// A grant is a six-character code the owner generates at the moment of a
// conversation. It expires (15 minutes by default), it is capped at a number
// of uses, it is scoped to one card, it is revocable, and every redemption is
// counted. A code that leaks after the fact opens nothing, which is what makes
// this different from simply putting the file on the card.

export const GRANT_DEFAULT_TTL_MINUTES = 15;
export const GRANT_DEFAULT_MAX_USES = 3;
export const GRANT_MAX_TTL_MINUTES = 24 * 60;
export const GRANT_MAX_USES_CAP = 25;
/** Active grants per card. Keeps the code space sparse and the UI honest. */
export const GRANT_MAX_ACTIVE = 10;

// Wrong-code attempts per IP per hour. Six characters from a 25-symbol
// alphabet is ~2.4e8 combinations; this makes brute force irrelevant.
const CODE_ATTEMPT_WINDOW_MS = 60 * 60 * 1000;
const CODE_MAX_ATTEMPTS = 20;

/**
 * How long a just-spent code can still fetch the files it opened.
 *
 * A use is a person, counted when the card is opened with a valid code. But
 * the whole point of opening the card is to then tap the document, which is a
 * second request, and with a one-use code that request would arrive at an
 * already-spent grant and 404: the one person you meant to give it to would be
 * the one person who could not download it. So file reads accept a spent grant
 * for a short window after its last use, while the code itself stops opening
 * the card for anyone new. Expiry still bounds everything.
 */
const SPENT_GRANT_FILE_GRACE_MS = 15 * 60 * 1000;

export type GrantView = {
  id: string;
  code: string;
  label: string | null;
  expiresAt: string;
  maxUses: number;
  uses: number;
  lastUsedAt: string | null;
  active: boolean;
};

export function grantView(g: {
  id: string;
  code: string;
  label: string | null;
  expiresAt: Date;
  maxUses: number;
  uses: number;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}): GrantView {
  return {
    id: g.id,
    code: g.code,
    label: g.label,
    expiresAt: g.expiresAt.toISOString(),
    maxUses: g.maxUses,
    uses: g.uses,
    lastUsedAt: g.lastUsedAt?.toISOString() ?? null,
    active: isActive(g),
  };
}

function isLive(g: { expiresAt: Date; revokedAt: Date | null }): boolean {
  return !g.revokedAt && g.expiresAt.getTime() > Date.now();
}

/** Can this code still open the card for someone new? */
function isActive(g: { expiresAt: Date; maxUses: number; uses: number; revokedAt: Date | null }): boolean {
  return isLive(g) && g.uses < g.maxUses;
}

/** Can this code still fetch a file it already opened? (see the grace note) */
function allowsFileRead(g: {
  expiresAt: Date;
  maxUses: number;
  uses: number;
  revokedAt: Date | null;
  lastUsedAt: Date | null;
}): boolean {
  if (!isLive(g)) return false;
  if (g.uses < g.maxUses) return true;
  return g.lastUsedAt !== null && Date.now() - g.lastUsedAt.getTime() < SPENT_GRANT_FILE_GRACE_MS;
}

/** Create an unlock grant for this attendee's locked card items. */
export async function createGrant(
  attendeeId: string,
  opts: { ttlMinutes?: number; maxUses?: number; label?: string | null; contactId?: string | null } = {}
): Promise<GrantView> {
  const ttl = Math.min(Math.max(opts.ttlMinutes ?? GRANT_DEFAULT_TTL_MINUTES, 1), GRANT_MAX_TTL_MINUTES);
  const maxUses = Math.min(Math.max(opts.maxUses ?? GRANT_DEFAULT_MAX_USES, 1), GRANT_MAX_USES_CAP);

  // Expired and spent grants are cleared out here rather than by a scheduler:
  // the only moment this table needs tidying is when someone adds to it.
  await prisma.fileGrant.deleteMany({
    where: { attendeeId, OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { not: null } }] },
  });

  const active = await prisma.fileGrant.count({ where: { attendeeId, revokedAt: null, expiresAt: { gt: new Date() } } });
  if (active >= GRANT_MAX_ACTIVE) {
    throw new Error("You already have the maximum number of active unlock codes. Revoke one first.");
  }

  // Codes only need to be unique per card, so a collision just means retry.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newUnlockCode();
    const clash = await prisma.fileGrant.findFirst({ where: { attendeeId, code } });
    if (clash) continue;
    const g = await prisma.fileGrant.create({
      data: {
        attendeeId,
        code,
        label: opts.label?.trim() || null,
        contactId: opts.contactId ?? null,
        expiresAt: new Date(Date.now() + ttl * 60_000),
        maxUses,
      },
    });
    return grantView(g);
  }
  throw new Error("Could not generate an unlock code. Try again.");
}

export type UnlockResult = { ok: true; grantId: string } | { ok: false; reason: "invalid" | "throttled" };

/**
 * Check a hand-typed or scanned code against one card's grants. Returns the
 * same "invalid" for unknown, expired, revoked and spent codes: the person
 * holding a dead code learns only that it does not work.
 *
 * Takes the caller's IP rather than a Request because the public card is a
 * server component, where the IP comes from headers() and there is no Request.
 */
export async function checkUnlockCode(ip: string, attendeeId: string, rawCode: string): Promise<UnlockResult> {
  const code = normalizeUnlockCode(rawCode ?? "");
  if (!code) return { ok: false, reason: "invalid" };

  const ipHash = sha256(ip || "unknown");
  const since = new Date(Date.now() - CODE_ATTEMPT_WINDOW_MS);
  const attempts = await prisma.submissionLog.count({ where: { ipHash, kind: "unlock", createdAt: { gte: since } } });
  if (attempts >= CODE_MAX_ATTEMPTS) return { ok: false, reason: "throttled" };

  const candidates = await prisma.fileGrant.findMany({ where: { attendeeId, revokedAt: null } });
  const match = candidates.find((g) => safeEqual(g.code, code) && isActive(g));
  if (!match) {
    // Only failures are logged, so a person unlocking legitimately (and then
    // reloading the page) never throttles themselves.
    await prisma.submissionLog.create({ data: { ipHash, emailHash: sha256(`unlock:${attendeeId}`), kind: "unlock" } });
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, grantId: match.id };
}

/**
 * Count one redemption. Called once per unlock session (when the card is
 * opened with a valid code), not once per file byte-range the browser fetches,
 * so "3 uses" means three people rather than three HTTP requests.
 */
export async function consumeGrant(grantId: string): Promise<void> {
  await prisma.fileGrant.update({
    where: { id: grantId },
    data: { uses: { increment: 1 }, lastUsedAt: new Date() },
  });
}

/**
 * True when this code may currently read this attendee's documents. Slightly
 * more permissive than opening the card: see SPENT_GRANT_FILE_GRACE_MS.
 */
export async function grantAllowsFile(attendeeId: string, rawCode: string): Promise<boolean> {
  const code = normalizeUnlockCode(rawCode ?? "");
  if (!code) return false;
  const candidates = await prisma.fileGrant.findMany({ where: { attendeeId, revokedAt: null } });
  return candidates.some((g) => safeEqual(g.code, code) && allowsFileRead(g));
}
