import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { rotateDocsCard } from "@/lib/fileAccess";
import { track } from "@/lib/track";

// Point the documents QR at a new slug.
//
// This is the kill switch that replaced unlock-code expiry. Because the
// documents link never expires, the owner needs a way to revoke it the moment
// they think a screenshot got away from them; because the open card keeps its
// own slug, anything already printed or shared still resolves to their public
// links afterwards.
export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token }, select: { id: true } });
  if (!me) return jsonError(401, "Invalid or missing token");

  const docsCardSlug = await rotateDocsCard(me.id);
  track("docs_card_rotated", { attendeeId: me.id });
  return NextResponse.json({ ok: true, docsCardSlug });
}
