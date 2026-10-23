"use client";

// Signup. Since the app went general (devlog Phase 45) this is the only way
// in: identity only (name, email, LinkedIn) so the card can display and email
// can verify. After verifying, users land in the card editor. The old
// "attendee / speaker / other" picker is gone; it only meant something
// against the GHC catalog.

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Field, Notice, SubmitButton, TextInput } from "@/components/forms";
import { getStoredToken, onTokenChange } from "@/components/planner";

export default function CardSignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [realEmail, setRealEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; devVerifyUrl?: string } | null>(null);
  // Someone already signed in has a card; a blank signup form would read as
  // "my account is gone". Same guard the old /attend page had.
  const sessionToken = useSyncExternalStore(onTokenChange, getStoredToken, () => null);
  const signedIn = typeof window !== "undefined" && Boolean(sessionToken);
  useEffect(() => {
    if (sessionToken) router.replace(`/me/${sessionToken}/card`);
  }, [sessionToken, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/attendees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, realEmail, linkedinUrl }),
      });
      const data = await res.json();
      setResult(
        res.ok
          ? { ok: true, message: data.message, devVerifyUrl: data.devVerifyUrl }
          : { ok: false, message: data.error ?? "Something went wrong." }
      );
    } catch {
      setResult({ ok: false, message: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  if (signedIn) return <p className="py-12 text-center text-sm text-stone-500">Opening your card…</p>;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1>Create your QR intro card</h1>
        <p className="text-sm text-stone-600 mt-1">
          Just the basics. Then build a card with your LinkedIn, GitHub, resume, and anything else, ready to share by
          QR the moment you meet someone.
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
        <form onSubmit={submit} className="space-y-5">
          <Field label="Name" required>
            <TextInput value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
          </Field>

          <Field label="Email" required hint="Private. Used only to verify you, never shown on your card or to anyone.">
            <TextInput type="email" value={realEmail} onChange={(e) => setRealEmail(e.target.value)} required />
          </Field>

          <Field label="LinkedIn URL" required hint="This is the first link on your card.">
            <TextInput value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} required placeholder="https://linkedin.com/in/you" />
          </Field>

          {result && !result.ok && <Notice kind="error">{result.message}</Notice>}
          <SubmitButton busy={busy}>Create my card</SubmitButton>
        </form>
      )}
    </div>
  );
}
