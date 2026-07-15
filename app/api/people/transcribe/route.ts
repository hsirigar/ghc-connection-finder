import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { transcribeAudio } from "@/lib/transcribe";

// Audio dictation -> text (Groq Whisper). Audio is transcribed and discarded,
// never stored. The returned text is shown to the owner to confirm/edit before
// they save it as a note. Dictate-AFTER only (see MEMORY-LAYER-SPEC.md §2).

const MAX_BYTES = 15 * 1024 * 1024; // ~a few minutes of compressed audio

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
  const file = form.get("audio");
  if (!(file instanceof File)) return jsonError(400, "Missing audio");
  if (file.size > MAX_BYTES) return jsonError(400, "Recording too long (keep it under a couple of minutes)");

  const result = await transcribeAudio(file);
  if ("error" in result) return jsonError(502, result.error);
  return NextResponse.json({ ok: true, text: result.text });
}
