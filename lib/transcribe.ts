// Voice-note transcription via Groq's Whisper (whisper-large-v3), using the
// existing GROQ_API_KEY. The audio is transcribed and never stored (privacy +
// storage — see MEMORY-LAYER-SPEC.md §2). Dictate-AFTER only: the UI records
// the owner narrating their own memory, never a live conversation.

const GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions";

export async function transcribeAudio(file: File): Promise<{ text: string } | { error: string }> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return { error: "Voice transcription needs GROQ_API_KEY; type your note instead." };

  const form = new FormData();
  form.set("file", file);
  form.set("model", "whisper-large-v3");
  form.set("response_format", "json");
  form.set("language", "en");

  try {
    const res = await fetch(GROQ_TRANSCRIBE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
    });
    if (!res.ok) return { error: `Transcription failed (${res.status}). Type your note instead.` };
    const data = await res.json();
    const text = (data.text ?? "").trim();
    return text ? { text } : { error: "Could not hear anything. Try again or type your note." };
  } catch {
    return { error: "Transcription failed. Type your note instead." };
  }
}
