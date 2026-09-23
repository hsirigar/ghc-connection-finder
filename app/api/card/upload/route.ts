import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { track } from "@/lib/track";

// File uploads for the QR card: profile photo or a document (e.g. resume).
// Multipart form: file=<blob>, purpose=photo|document. Stored in Postgres
// (3 MB cap; see StoredFile model comment for the scaling rationale).

const MAX_BYTES = 3 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DOC_TYPES = new Set(["application/pdf"]);
const MAX_FILES_PER_USER = 20;

export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me) return jsonError(401, "Invalid or missing token");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError(400, "Expected multipart form data");
  }
  const purpose = form.get("purpose");
  const file = form.get("file");
  if (!(file instanceof File)) return jsonError(400, "Missing file");
  if (purpose !== "photo" && purpose !== "document") return jsonError(400, "purpose must be photo or document");

  const allowed = purpose === "photo" ? PHOTO_TYPES : DOC_TYPES;
  if (!allowed.has(file.type)) {
    return jsonError(400, purpose === "photo" ? "Photos must be JPEG, PNG, or WebP" : "Documents must be PDF");
  }
  if (file.size > MAX_BYTES) return jsonError(400, "File too large (3 MB max)");

  const count = await prisma.storedFile.count({ where: { attendeeId: me.id } });
  if (count >= MAX_FILES_PER_USER) return jsonError(429, "Upload limit reached; remove an item first");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const stored = await prisma.storedFile.create({
    data: {
      attendeeId: me.id,
      // Original filename discarded: avoids leaking local paths/PII in URLs.
      name: purpose === "photo" ? "photo" : "document.pdf",
      // Explicit, because it decides whether this file is ever servable
      // without a credential (see app/api/files/[id]).
      purpose,
      mimeType: file.type,
      bytes,
    },
  });

  if (purpose === "photo") {
    // Replace previous photo and free its storage.
    if (me.photoFileId) await prisma.storedFile.deleteMany({ where: { id: me.photoFileId, attendeeId: me.id } });
    await prisma.attendee.update({ where: { id: me.id }, data: { photoFileId: stored.id } });
  }
  track("card_file_uploaded", { purpose });
  return NextResponse.json({ ok: true, fileId: stored.id });
}
