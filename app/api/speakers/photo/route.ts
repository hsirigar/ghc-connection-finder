import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { track } from "@/lib/track";

// A speaker's own headshot.
//
// Never imported: the catalog sync pulls no images, and nothing here reaches
// out to LinkedIn or anywhere else. A speaker uploads their own picture or
// their listing has none.
//
// The upload is authenticated with the speaker's access token, and the result
// is parked in pendingPhotoFileId so it appears only once a moderator
// approves, exactly as a claimed LinkedIn URL already does. That also means
// an approved speaker who swaps their photo goes back through review, which
// is the point: the public listing never changes on an unreviewed upload.
const MAX_BYTES = 3 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const sp = await prisma.speaker.findUnique({ where: { accessToken: token } });
  if (!sp || !sp.emailVerified) return jsonError(401, "Invalid or missing token");

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return jsonError(400, "No file");
  if (!ALLOWED.has(file.type)) return jsonError(400, "Use a JPEG, PNG or WebP image");
  if (file.size > MAX_BYTES) return jsonError(400, "File too large (3 MB max)");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const stored = await prisma.storedFile.create({
    data: { speakerId: sp.id, name: "photo", mimeType: file.type, purpose: "photo", bytes: Buffer.from(bytes) },
  });

  // Replace any previous pending upload so unreviewed images do not pile up.
  if (sp.pendingPhotoFileId && sp.pendingPhotoFileId !== stored.id) {
    await prisma.storedFile.deleteMany({ where: { id: sp.pendingPhotoFileId, speakerId: sp.id } });
  }
  await prisma.speaker.update({ where: { id: sp.id }, data: { pendingPhotoFileId: stored.id } });
  track("speaker_photo_uploaded", { speakerId: sp.id });

  return NextResponse.json({
    ok: true,
    fileId: stored.id,
    message: "Uploaded. It appears on your listing once a moderator approves it.",
  });
}
