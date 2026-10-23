import type { Attendee, Contact, FollowUp, Interaction } from "@prisma/client";
import { prisma } from "./db";
import { embed } from "./embeddings";
import { embeddingToBytes, fromJson, toJson } from "./serialize";
import type { ProfileInput } from "./validation";

// Shared helpers for the relationship-memory layer.

export function contactEmbeddingText(c: Contact, interactions: { rawText: string }[]): string {
  return [c.name, c.roleLabel, c.company, ...interactions.map((i) => i.rawText)].filter(Boolean).join(". ");
}

/** Recompute a contact's embedding (used by the goal-match priority sort). */
export async function refreshContactEmbedding(contactId: string): Promise<void> {
  const c = await prisma.contact.findUnique({ where: { id: contactId }, include: { interactions: true } });
  if (!c) return;
  const vec = await embed(contactEmbeddingText(c, c.interactions));
  await prisma.contact.update({ where: { id: contactId }, data: { embedding: embeddingToBytes(vec) } });
}

// The owner side of the goal-match priority sort. This vector used to be a
// by-product of catalog matching; with matching unlinked it is computed here,
// from the same profile fields the follow-up drafts already read.
export function ownerEmbeddingText(a: Attendee): string {
  return [a.organization, a.freeTextGoal, ...fromJson(a.goals), ...fromJson(a.topicsOfInterest), ...fromJson(a.skillsToHighlight ?? "[]")]
    .filter(Boolean)
    .join(". ");
}

/** Recompute the owner's embedding; clears it when the profile has nothing to embed. */
export async function refreshOwnerEmbedding(attendeeId: string): Promise<void> {
  const a = await prisma.attendee.findUnique({ where: { id: attendeeId } });
  if (!a) return;
  const text = ownerEmbeddingText(a);
  const embedding = text.trim() ? embeddingToBytes(await embed(text)) : null;
  await prisma.attendee.update({ where: { id: attendeeId }, data: { embedding } });
}

/** Compact text blob describing a contact, for natural-language search. */
export function contactSearchBlob(
  c: Contact,
  interactions: Interaction[],
  followUps: FollowUp[]
): string {
  const openFollowUps = followUps.filter((f) => f.status === "open");
  return [
    c.name,
    c.roleLabel && `role: ${c.roleLabel}`,
    c.company && `company: ${c.company}`,
    `notes: ${interactions.map((i) => i.rawText).join(" | ")}`,
    openFollowUps.length > 0 ? `open follow-ups: ${openFollowUps.map((f) => f.reason).join("; ")}` : "no open follow-ups (not yet followed up or already done)",
  ]
    .filter(Boolean)
    .join(". ")
    .slice(0, 600);
}

export const ROLE_OPTIONS = ["student", "recruiter", "engineer", "founder", "manager", "researcher", "other"] as const;

/** Attendee columns for a profile save; fields left out of the input stay untouched. */
export function profileColumns(p: ProfileInput) {
  return {
    name: p.name,
    linkedinUrl: p.linkedinUrl,
    ...(p.organization !== undefined ? { organization: p.organization || null } : {}),
    ...(p.freeTextGoal !== undefined ? { freeTextGoal: p.freeTextGoal } : {}),
    ...(p.topicsOfInterest !== undefined ? { topicsOfInterest: toJson(p.topicsOfInterest) } : {}),
    ...(p.skillsToHighlight !== undefined ? { skillsToHighlight: toJson(p.skillsToHighlight) } : {}),
  };
}
