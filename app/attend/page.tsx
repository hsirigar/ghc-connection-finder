"use client";

// Attendee signup: the rich questionnaire (see components/AttendeeQuestionnaire
// and lib/questionnaire.ts for the design). Personalization depends on asking
// the right questions, so this is deliberately thorough but chip-based: ~4
// minutes, almost no typing.

import { useState } from "react";
import { Notice } from "@/components/forms";
import { AttendeeQuestionnaire, type QuestionnairePayload } from "@/components/AttendeeQuestionnaire";

export default function AttendPage() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; devVerifyUrl?: string } | null>(null);

  async function submit(payload: QuestionnairePayload) {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/attendees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setResult(res.ok ? { ok: true, message: data.message, devVerifyUrl: data.devVerifyUrl } : { ok: false, message: data.error ?? "Something went wrong." });
      if (res.ok) window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setResult({ ok: false, message: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Get your GHC matches</h1>
        <p className="text-sm text-stone-600 mt-1">
          Mostly taps, almost no typing (~4 minutes). The more you answer, the sharper your session, company, and
          people matches. Your answers stay private; matching uses them, people never see them.
        </p>
      </div>

      {result?.ok ? (
        <Notice kind="success">
          {result.message}
          {result.devVerifyUrl && (
            <p className="mt-2">
              <span className="font-medium">Local dev shortcut</span> (email delivery unavailable):{" "}
              <a href={result.devVerifyUrl} className="underline">
                open your verification link
              </a>
            </p>
          )}
        </Notice>
      ) : (
        <AttendeeQuestionnaire
          askEmail
          busy={busy}
          submitLabel="Get my matches"
          onSubmit={submit}
          errorMessage={result && !result.ok ? result.message : null}
        />
      )}
    </div>
  );
}
