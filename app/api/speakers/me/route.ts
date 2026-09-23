import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";

// The speaker's own view of their listing, token-authed. Deliberately narrow:
// identity, approval state, and their photo. Never another speaker's data.
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const sp = await prisma.speaker.findUnique({ where: { accessToken: token } });
  if (!sp || !sp.emailVerified) return jsonError(404, "Not found");

  return NextResponse.json({
    name: sp.name,
    title: sp.title,
    company: sp.company,
    approved: sp.approved,
    photoUrl: sp.photoFileId ? `/api/files/${sp.photoFileId}` : null,
    // The pending one needs the token: it is not public until approved.
    pendingPhotoUrl: sp.pendingPhotoFileId
      ? `/api/files/${sp.pendingPhotoFileId}?token=${encodeURIComponent(token)}`
      : null,
  });
}
