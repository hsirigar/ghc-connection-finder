"use client";

import { useState } from "react";
import { Field, Notice, SubmitButton, TextInput } from "@/components/forms";

export default function DeleteMyDataPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/delete-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      setResult(res.ok ? { ok: true, message: data.message } : { ok: false, message: data.error });
    } catch {
      setResult({ ok: false, message: "Network error - please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Delete my data</h1>
        <p className="text-sm text-stone-600 mt-1">
          Enter the email you signed up with and we&apos;ll send a confirmation link that permanently deletes
          everything associated with it - attendee profile, speaker listing, and/or company listing.
        </p>
      </div>
      {result?.ok ? (
        <Notice kind="success">{result.message}</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email" required>
            <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          {result && !result.ok && <Notice kind="error">{result.message}</Notice>}
          <SubmitButton busy={busy}>Send deletion link</SubmitButton>
        </form>
      )}
    </div>
  );
}
