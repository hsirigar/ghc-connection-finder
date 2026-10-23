"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, Notice, SubmitButton, TextInput } from "@/components/forms";

export function VerifyConfirm({ token, purpose, entityType }: { token: string; purpose: "verify_email" | "delete_data"; entityType: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // After attendee verification, offer password creation so they can log in
  // anytime instead of depending on the emailed link.
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  // Everyone lands on the card editor: the card is the first thing a new
  // account needs, and it links on to My people.
  const destination = (at: string) => `/me/${at}/card`;

  const isDelete = purpose === "delete_data";

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
      } else if (data.purpose === "verify_email" && data.entityType === "attendee" && data.accessToken) {
        setAccessToken(data.accessToken);
      } else if (data.purpose === "verify_email") {
        // Only a speaker/company link issued before the GHC catalog was
        // unlinked can get here; the listing pages they pointed to are gone.
        setDone("Email verified. Thanks!");
      } else {
        setDone("Your data has been permanently deleted.");
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/set-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: accessToken, password }),
    });
    const d = await res.json();
    setBusy(false);
    if (res.ok) router.push(destination(accessToken!));
    else setError(d.error);
  }

  if (done) {
    return (
      <div className="mx-auto max-w-md py-12 space-y-4">
        <Notice kind="success">{done}</Notice>
      </div>
    );
  }

  if (accessToken) {
    return (
      <div className="mx-auto max-w-md py-12 space-y-4">
        <Notice kind="success">Email verified! One last thing:</Notice>
        <h1>Create a password</h1>
        <p className="text-sm text-stone-600">
          So you can log in at any time with your email, from any device, without hunting for this link.
        </p>
        <form onSubmit={savePassword} className="space-y-4">
          <Field label="Password" required hint="At least 8 characters.">
            <TextInput
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
              autoComplete="new-password"
            />
          </Field>
          {error && <Notice kind="error">{error}</Notice>}
          <div className="flex items-center gap-4">
            <SubmitButton busy={busy}>Save &amp; set up my card</SubmitButton>
            <button type="button" onClick={() => router.push(destination(accessToken))} className="text-sm text-stone-600 underline">
              Skip for now
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md text-center space-y-4 py-12">
      <h1>{isDelete ? "Confirm deletion" : "Confirm your email"}</h1>
      <p className="text-sm text-stone-600">
        {isDelete
          ? `This permanently deletes your ${entityType} data from Notecard. This cannot be undone.`
          : entityType === "attendee"
            ? "Click below to verify your email and set up your card."
            : "Click below to verify your email."}
      </p>
      {error && <Notice kind="error">{error}</Notice>}
      <button
        onClick={confirm}
        disabled={busy}
        className={`rounded-lg px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50 ${
          isDelete ? "bg-red-600 hover:bg-red-700" : "bg-accent-700 hover:bg-accent-800"
        }`}
      >
        {busy ? "Working…" : isDelete ? "Permanently delete my data" : entityType === "attendee" ? "Verify & continue" : "Verify my listing"}
      </button>
    </div>
  );
}
