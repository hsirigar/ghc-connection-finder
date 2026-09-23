import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import {
  GRANT_DEFAULT_MAX_USES,
  GRANT_DEFAULT_TTL_MINUTES,
  GRANT_MAX_TTL_MINUTES,
  GRANT_MAX_USES_CAP,
  createGrant,
  grantView,
} from "@/lib/fileAccess";
import { track } from "@/lib/track";

// Unlock codes for the card items the owner marked "unlock" (token-authed:
// only the card's owner can mint or revoke them).

async function attendeeFromToken(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return null;
  return prisma.attendee.findUnique({ where: { accessToken: token } });
}

export async function GET(req: Request) {
  const me = await attendeeFromToken(req);
  if (!me) return jsonError(401, "Invalid or missing token");
  const grants = await prisma.fileGrant.findMany({
    where: { attendeeId: me.id, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ grants: grants.map(grantView) });
}

const createSchema = z.object({
  ttlMinutes: z.number().int().min(1).max(GRANT_MAX_TTL_MINUTES).optional(),
  maxUses: z.number().int().min(1).max(GRANT_MAX_USES_CAP).optional(),
  label: z.string().trim().max(60).optional(),
  contactId: z.string().max(40).optional(),
});

export async function POST(req: Request) {
  const me = await attendeeFromToken(req);
  if (!me) return jsonError(401, "Invalid or missing token");

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));

  // A contact id, when given, must be one of this owner's own contacts.
  let contactId: string | null = null;
  if (parsed.data.contactId) {
    const contact = await prisma.contact.findFirst({
      where: { id: parsed.data.contactId, attendeeId: me.id },
      select: { id: true },
    });
    if (!contact) return jsonError(404, "Contact not found");
    contactId = contact.id;
  }

  try {
    const grant = await createGrant(me.id, {
      ttlMinutes: parsed.data.ttlMinutes ?? GRANT_DEFAULT_TTL_MINUTES,
      maxUses: parsed.data.maxUses ?? GRANT_DEFAULT_MAX_USES,
      label: parsed.data.label ?? null,
      contactId,
    });
    track("card_grant_created", { maxUses: grant.maxUses });
    return NextResponse.json({ ok: true, grant });
  } catch (e) {
    return jsonError(400, e instanceof Error ? e.message : "Could not create an unlock code");
  }
}

export async function DELETE(req: Request) {
  const me = await attendeeFromToken(req);
  if (!me) return jsonError(401, "Invalid or missing token");
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return jsonError(400, "id required");

  const { count } = await prisma.fileGrant.updateMany({
    where: { id, attendeeId: me.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (count === 0) return jsonError(404, "Not found");
  track("card_grant_revoked", {});
  return NextResponse.json({ ok: true });
}
