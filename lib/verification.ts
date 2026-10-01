import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { deletionEmail, profileUpdateEmail, sendEmail, verificationEmail } from "./email";
import { newVerificationToken } from "./tokens";
import { track } from "./track";

// Email-verification + deletion-confirmation flows (spec §6, §7). No accounts
// or passwords anywhere: possession of the emailed link is the identity proof.

export type EntityType = "attendee" | "speaker" | "company";

// Links are single-use, and issuing a new one kills any previous unused link
// for the same entity+purpose. Lifetime depends on what the link can do:
//  - First-time confirmation of a new, unverified entry (no payload): 24 hours.
//    It can only activate a profile the clicker just created, and ten minutes
//    lost real signups: people sign up on a laptop and open the mail later on
//    a phone, or find it in spam a day on.
//  - Anything that changes an existing entry (payload: re-submitted answers,
//    speaker/company claims) or deletes data: 10 minutes. These can be
//    started by a stranger who knows the address (SECURITY.md #25), so the
//    window for a habitual click stays short.
export const TOKEN_TTL_MS = 10 * 60 * 1000;
export const SIGNUP_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export function tokenTtlMs(t: { purpose: string; payload: string | null }): number {
  return t.purpose === "verify_email" && !t.payload ? SIGNUP_TOKEN_TTL_MS : TOKEN_TTL_MS;
}

export function ttlLabel(ms: number): string {
  return ms >= 60 * 60 * 1000 ? `${ms / (60 * 60 * 1000)} hours` : `${ms / 60000} minutes`;
}

export function baseUrl(): string {
  return process.env.APP_BASE_URL?.replace(/\/$/, "") || "http://localhost:3000";
}

export async function issueVerification(
  entityType: EntityType,
  entityId: string,
  email: string,
  // Field updates applied only on confirmation (e.g. claim data, or a whole
  // re-submitted questionnaire): nothing user-supplied touches a listing
  // before its email is verified. Values are any JSON-serializable column
  // value, not just strings.
  payload?: Record<string, unknown>
): Promise<{ link: string; delivered: boolean }> {
  // Requesting a new link invalidates all previous unused ones for this entity.
  await prisma.verificationToken.deleteMany({
    where: { entityType, entityId, purpose: "verify_email", usedAt: null },
  });
  const t = await prisma.verificationToken.create({
    data: { token: newVerificationToken(), entityType, entityId, email, purpose: "verify_email", payload: payload ? JSON.stringify(payload) : null },
  });
  const link = `${baseUrl()}/verify/${t.token}`;
  const label = entityType === "attendee" ? "attendee profile" : entityType === "speaker" ? "speaker listing" : "company listing";
  // A payload means there are pending edits to an entry that already exists,
  // which needs copy that makes "I didn't do this" the obvious safe path.
  const body = payload ? profileUpdateEmail(link) : verificationEmail(link, label);
  const { delivered } = await sendEmail({ to: email, ...body });
  if (!delivered) track("email_delivery_failed", { entityType });
  return { link, delivered };
}

export async function issueDeletion(entityType: EntityType, entityId: string, email: string): Promise<void> {
  await prisma.verificationToken.deleteMany({
    where: { entityType, entityId, purpose: "delete_data", usedAt: null },
  });
  const t = await prisma.verificationToken.create({
    data: { token: newVerificationToken(), entityType, entityId, email, purpose: "delete_data" },
  });
  const link = `${baseUrl()}/verify/${t.token}`;
  await sendEmail({ to: email, ...deletionEmail(link) });
}

export type ConsumeResult =
  | { ok: true; purpose: "verify_email"; entityType: EntityType; entityId: string; accessToken: string | null }
  | { ok: true; purpose: "delete_data"; entityType: EntityType; entityId: string; accessToken: null }
  | { ok: false; error: string };

/** Consume a token: mark entity verified (or delete its data) exactly once. */
export async function consumeToken(token: string): Promise<ConsumeResult> {
  const t = await prisma.verificationToken.findUnique({ where: { token } });
  if (!t) return { ok: false, error: "This link is invalid." };
  if (t.usedAt) return { ok: false, error: "This link was already used." };
  const ttl = tokenTtlMs(t);
  if (Date.now() - t.createdAt.getTime() > ttl)
    return { ok: false, error: `This link has expired (it was valid for ${ttlLabel(ttl)}). Please request a new one.` };

  await prisma.verificationToken.update({ where: { token }, data: { usedAt: new Date() } });
  const entityType = t.entityType as EntityType;

  if (t.purpose === "delete_data") {
    // Hard delete (spec §7 data-deletion). Sessions/match results cascade.
    if (entityType === "attendee") await prisma.attendee.delete({ where: { id: t.entityId } }).catch(() => {});
    if (entityType === "speaker") await prisma.speaker.delete({ where: { id: t.entityId } }).catch(() => {});
    if (entityType === "company") await prisma.company.delete({ where: { id: t.entityId } }).catch(() => {});
    return { ok: true, purpose: "delete_data", entityType, entityId: t.entityId, accessToken: null };
  }

  // Deferred fields land together with the verified flag, never before. This
  // is what stops a stranger who merely knows your email address from editing
  // your profile: their answers sit here until you click the link in your own
  // inbox.
  let extra: Record<string, unknown> = {};
  try {
    extra = t.payload ? (JSON.parse(t.payload) as Record<string, unknown>) : {};
  } catch {
    extra = {};
  }

  let accessToken: string | null = null;
  if (entityType === "attendee") {
    const a = await prisma.attendee
      .update({ where: { id: t.entityId }, data: { emailVerified: true, ...extra } as Prisma.AttendeeUpdateInput })
      .catch(() => null);
    accessToken = a?.accessToken ?? null;
  } else if (entityType === "speaker") {
    // Manual moderation for every speaker identity: email verification only
    // proves inbox ownership. A claim's LinkedIn edit is parked in
    // pendingLinkedin so the public listing never changes before the
    // moderator checks it (approval applies it, see admin actions).
    const { linkedinUrl, ...rest } = extra;
    const claimedLinkedin = typeof linkedinUrl === "string" && linkedinUrl ? linkedinUrl : null;
    const s = await prisma.speaker
      .update({
        where: { id: t.entityId },
        data: { emailVerified: true, ...rest, ...(claimedLinkedin ? { pendingLinkedin: claimedLinkedin } : {}) } as Prisma.SpeakerUpdateInput,
      })
      .catch(() => null);
    accessToken = s?.accessToken ?? null;
    if (s && !s.approved) track("speaker_needs_review", { speakerId: s.id, source: s.source });
  } else {
    const c = await prisma.company
      .update({ where: { id: t.entityId }, data: { emailVerified: true, ...extra } as Prisma.CompanyUpdateInput })
      .catch(() => null);
    accessToken = c?.accessToken ?? null;
  }
  if (accessToken === null) return { ok: false, error: "This entry no longer exists." };
  return { ok: true, purpose: "verify_email", entityType, entityId: t.entityId, accessToken };
}
