"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, Notice, SubmitButton, TextInput } from "@/components/forms";

export function VerifyConfirm({ token, purpose, entityType }: { token: string; purpose: "verify_email" | "delete_data"; entityType: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speakerToken, setSpeakerToken] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // After attendee verification, offer password creation so they can log in
  // anytime instead of depending on the emailed link.
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  // Card-first signups (no questionnaire) go to the card editor; everyone
  // else goes to their matches.
  const [profileComplete, setProfileComplete] = useState(true);
  const destination = (at: string) => (profileComplete ? `/matches/${at}` : `/me/${at}/card`);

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
        setProfileComplete(data.profileComplete !== false);
        setAccessToken(data.accessToken);
      } else if (data.purpose === "verify_email") {
        // Speakers now have somewhere to go. Before this they verified and
        // were handed nothing, so their access token existed but was never
        // usable and they could not add a photo or see their own status.
        if (data.entityType === "speaker" && data.accessToken) setSpeakerToken(data.accessToken as string);
        setDone(
          data.entityType === "speaker"
            ? "Email verified. A moderator will now do a quick identity check; your listing goes live once approved."
            : "Your listing is verified and now live in the directory. Thanks!"
        );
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
        {speakerToken && (
          <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-4">
            <p className="text-sm text-stone-700">
              Your speaker page is where you can add a photo and check whether your listing is live. Bookmark it: this
              link is how you get back in.
            </p>
            <a href={`/speaker/${speakerToken}`} className="inline-block text-sm text-accent-800 underline">
              Open my speaker page →
            </a>
          </div>
        )}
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
            <SubmitButton busy={busy}>{profileComplete ? "Save & see my matches" : "Save & set up my card"}</SubmitButton>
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
            ? "Click below to verify your email and see your matches."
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
