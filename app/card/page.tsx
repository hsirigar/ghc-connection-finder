"use client";

// Card-first signup: skip the matching questionnaire entirely and go straight
// to a shareable QR intro card. Collects only identity (name, email, LinkedIn,
// role) so the card can display and email can verify; interests can be added
// later from the profile page to unlock matching. After verifying, these users
// are routed straight to the card editor (see /api/verify profileComplete).

import Link from "next/link";
import { useState } from "react";
import { Field, Notice, SubmitButton, TextInput } from "@/components/forms";
import { EventRolePicker, eventRoleValue, type EventRoleChoice } from "@/components/EventRolePicker";

export default function CardSignupPage() {
  const [name, setName] = useState("");
  const [realEmail, setRealEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [eventRoleChoice, setEventRoleChoice] = useState<EventRoleChoice | null>(null);
  const [eventRoleOther, setEventRoleOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; devVerifyUrl?: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const eventRole = eventRoleValue(eventRoleChoice, eventRoleOther);
    if (!eventRole) {
      setResult({ ok: false, message: "Please tell us if you're an attendee, speaker, or other." });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      // Same endpoint as the full questionnaire; interests default to empty,
      // which is exactly what marks this as a card-first signup.
      const res = await fetch("/api/attendees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, realEmail, linkedinUrl, eventRole, contactVisible: false }),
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

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Create your QR intro card</h1>
        <p className="text-sm text-stone-600 mt-1">
          No questionnaire. Just the basics, then build a card with your LinkedIn, GitHub, resume, and anything else,
          ready to share by QR the moment you meet someone.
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

          <EventRolePicker choice={eventRoleChoice} otherText={eventRoleOther} onChoice={setEventRoleChoice} onOtherText={setEventRoleOther} />

          {result && !result.ok && <Notice kind="error">{result.message}</Notice>}
          <SubmitButton busy={busy}>Create my card</SubmitButton>

          <p className="text-xs text-stone-500">
            Want personalized matches too?{" "}
            <Link href="/attend" className="text-accent-800 underline">
              Take the full questionnaire instead
            </Link>{" "}
            , you can always add a card afterward.
          </p>
        </form>
      )}
    </div>
  );
}
