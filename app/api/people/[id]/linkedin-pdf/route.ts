import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { extractPdfText } from "@/lib/pdftext";
import { track } from "@/lib/track";

// Upload a contact's LinkedIn "Save to PDF" export -> extract text -> store as
// the contact's bio (which powers prep). The PDF is never stored: we extract
// text and discard it. Legal alternative to scraping (see MEMORY-LAYER-SPEC §2).

const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me) return jsonError(401, "Invalid or missing token");
  const contact = await prisma.contact.findFirst({ where: { id, attendeeId: me.id } });
  if (!contact) return jsonError(404, "Not found");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError(400, "Expected multipart form data");
  }
  const file = form.get("file");
  if (!(file instanceof File)) return jsonError(400, "Missing file");
  if (file.type !== "application/pdf") return jsonError(400, "Please upload a PDF");
  if (file.size > MAX_BYTES) return jsonError(400, "PDF too large (10 MB max)");

  let text: string;
  try {
    text = await extractPdfText(new Uint8Array(await file.arrayBuffer()));
  } catch {
    return jsonError(422, "Could not read that PDF. Try re-downloading it from LinkedIn.");
  }
  if (!text) return jsonError(422, "No text found in that PDF.");

  // PDF discarded; only the extracted text is kept.
  await prisma.contact.update({ where: { id }, data: { bio: text, recallSummary: null, report: null } });
  track("contact_pdf_imported", {});
  return NextResponse.json({ ok: true, text });
}
