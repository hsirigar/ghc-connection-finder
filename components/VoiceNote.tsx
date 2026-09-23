"use client";

// Voice capture for notes. The intended use is the owner narrating what
// happened AFTER a conversation (see MEMORY-LAYER-SPEC.md §2); recording
// someone else is their call to make with that person's agreement, which the
// inline copy now says in one line rather than three. Audio goes to Groq
// Whisper, comes back as text
// for them to edit, and is never stored.

import { useRef, useState } from "react";

export function VoiceNote({ token, onTranscript }: { token: string; onTranscript: (text: string) => void }) {
  const [state, setState] = useState<"idle" | "recording" | "transcribing" | "error">("idle");
  const [error, setError] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  async function start() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Recording isn't supported here; type your note instead.");
      setState("error");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setState("transcribing");
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        const fd = new FormData();
        fd.set("audio", new File([blob], "note.webm", { type: blob.type }));
        try {
          const res = await fetch(`/api/people/transcribe?token=${encodeURIComponent(token)}`, { method: "POST", body: fd });
          const data = await res.json();
          if (res.ok) {
            onTranscript(data.text);
            setState("idle");
          } else {
            setError(data.error ?? "Transcription failed.");
            setState("error");
          }
        } catch {
          setError("Network error during transcription.");
          setState("error");
        }
      };
      recorderRef.current = rec;
      rec.start();
      setState("recording");
    } catch {
      setError("Microphone permission denied; type your note instead.");
      setState("error");
    }
  }

  function stop() {
    recorderRef.current?.stop();
  }

  return (
    <div className="space-y-1">
      {state === "recording" ? (
        <button type="button" onClick={stop} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700">
          ● Stop &amp; transcribe
        </button>
      ) : (
        <button
          type="button"
          onClick={start}
          disabled={state === "transcribing"}
          className="rounded-lg border border-accent-300 bg-white px-4 py-2 text-sm font-medium text-accent-800 hover:border-accent-500 disabled:opacity-50"
        >
          {state === "transcribing" ? "Transcribing…" : "🎙 Dictate a note"}
        </button>
      )}
      {/* One line, not three. The previous version stacked a prohibition and a
          third-party-processing notice at the moment of use, which is where a
          warning is least likely to be read and most likely to be dismissed.
          The full disclosure still lives on /about, linked here, which is the
          right place for it. */}
      <p className="text-xs text-stone-500">
        Dictate <em>after</em> your conversation, or ask the person you&apos;re talking to if they&apos;re okay to be
        recorded.{" "}
        <a href="/about" className="underline hover:text-accent-800">
          How AI is used
        </a>
      </p>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
