"use client";

// Landing page for the "Stop these reminders" link in the reminder email.
//
// Nothing happens on load: the opt-out needs a click. Mail clients prefetch
// links to build previews and scan for phishing, so a page that unsubscribed
// on arrival would silently opt people out who only received the message.

import Link from "next/link";
import { use, useState } from "react";

export default function Unsubscribe({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [state, setState] = useState<"idle" | "busy" | "done" | "resubscribed" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function set(optOut: boolean) {
    setState("busy");
    setError(null);
    try {
      const res = await fetch("/api/reminders/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, optOut }),
      });
      const text = await res.text();
      const d = text ? (JSON.parse(text) as { error?: string }) : {};
      if (res.ok) setState(optOut ? "done" : "resubscribed");
      else {
        setError(d.error ?? `Something went wrong (error ${res.status}).`);
        setState("error");
      }
    } catch {
      setError("Couldn't reach the server. Please try again.");
      setState("error");
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <h1 className="text-2xl font-bold">Follow-up reminders</h1>

      {(state === "idle" || state === "busy" || state === "error") && (
        <>
          <p className="text-sm text-stone-600">
            These are the monthly emails about people you met and follow-ups you have not closed yet. Turning them off
            changes nothing else: your profile, matches, and saved people all stay exactly as they are.
          </p>
          <button
            onClick={() => set(true)}
            disabled={state === "busy"}
            className="rounded-lg bg-accent-800 px-4 py-2 text-sm font-medium text-white hover:bg-accent-700 disabled:opacity-50"
          >
            {state === "busy" ? "Saving…" : "Stop sending reminders"}
          </button>
          {error && <p className="text-sm text-rose-700">{error}</p>}
        </>
      )}

      {state === "done" && (
        <>
          <p className="text-sm text-stone-700">
            Done. No more reminder emails. You will still get the transactional ones you ask for, like a verification or
            access link.
          </p>
          <button onClick={() => set(false)} className="text-sm text-accent-800 underline">
            Actually, turn them back on
          </button>
        </>
      )}

      {state === "resubscribed" && <p className="text-sm text-stone-700">Reminders are back on.</p>}

      <p className="text-sm text-stone-600">
        <Link href="/" className="text-accent-800 underline">
          Back to GHC Connection Finder
        </Link>
      </p>
    </div>
  );
}
