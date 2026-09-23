"use client";

// Attendee signup: the rich questionnaire (see components/AttendeeQuestionnaire
// and lib/questionnaire.ts for the design). Personalization depends on asking
// the right questions, so this is deliberately thorough but chip-based: ~4
// minutes, almost no typing.

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Notice } from "@/components/forms";
import { AttendeeQuestionnaire, type QuestionnairePayload } from "@/components/AttendeeQuestionnaire";
import { getStoredToken, onTokenChange } from "@/components/planner";

export default function AttendPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; devVerifyUrl?: string } | null>(null);
  // Someone already signed in has answers; this page would show them a blank
  // form, which reads as "my profile is gone". Send them to the same
  // questionnaire filled in and editable. Guarded on the landing card too,
  // but this catches every other way in: a bookmark, the back button, a link
  // from an old email.
  //
  // Read through useSyncExternalStore rather than setState-in-an-effect:
  // localStorage is an external store, the server snapshot (null) keeps
  // hydration consistent, and the effect then only drives the router.
  const sessionToken = useSyncExternalStore(onTokenChange, getStoredToken, () => null);
  const signedIn = typeof window !== "undefined" && Boolean(sessionToken);
  useEffect(() => {
    if (sessionToken) router.replace(`/me/${sessionToken}`);
  }, [sessionToken, router]);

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

  if (signedIn) return <p className="py-12 text-center text-sm text-stone-500">Opening your profile…</p>;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1>Get your GHC matches</h1>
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
