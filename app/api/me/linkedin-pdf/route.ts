import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { extractPdfText } from "@/lib/pdftext";
import { profileFromResume } from "@/lib/relationshipAI";
import { track } from "@/lib/track";

// Onboarding helper: the owner uploads their own LinkedIn "Save to PDF"
// export -> extract text -> AI maps it into questionnaire fields (topics,
// skills, a goal summary) which the client prefills for the owner to review
// and save. The PDF is never stored. Nothing is saved here; the user reviews
// and saves on the profile form (so the AI never silently overwrites answers).

const MAX_BYTES = 10 * 1024 * 1024;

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

  const profile = await profileFromResume(text);
  if (!profile) return jsonError(502, "Could not read a profile from that PDF. You can still fill the form manually.");
  track("profile_pdf_imported", {});
  // PDF discarded; return suggestions for the user to review before saving.
  return NextResponse.json({ ok: true, suggestions: profile });
}
