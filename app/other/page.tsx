"use client";

// Entry flow for everyone who isn't a classic attendee or speaker: volunteers,
// exhibitor booth staff, press, organizers, faculty. A short questionnaire
// tuned to why THEY network (no job-hunt branch), same account underneath:
// they get a QR card, people capture, and attendee matching if visible.

import Link from "next/link";
import { useState } from "react";
import { CheckboxGroup, Field, Notice, RadioGroup, SubmitButton, TagInput, TextInput } from "@/components/forms";
import { INTERESTS, OTHER_ROLES } from "@/lib/questionnaire";

const OTHER_LOOKING_FOR = ["Networking", "Friends & community", "Hiring / recruiting", "Speaking opportunities", "Mentoring others", "Learning"] as const;

export default function OtherSignupPage() {
  const [name, setName] = useState("");
  const [realEmail, setRealEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [role, setRole] = useState<string | null>(null);
  const [roleOther, setRoleOther] = useState("");
  const [organization, setOrganization] = useState("");
  const [lookingFor, setLookingFor] = useState<string[]>([]);
  const [interests, setInterests] = useState<string[]>([]);
  const [contactVisible, setContactVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; devVerifyUrl?: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const eventRole = role === "Other" ? roleOther.trim() : role;
    if (!eventRole) {
      setResult({ ok: false, message: "Please pick (or describe) what you are at GHC." });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/attendees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          realEmail,
          linkedinUrl,
          eventRole,
          organization: organization.trim() || undefined,
          goals: lookingFor,
          topicsOfInterest: interests,
          contactVisible,
        }),
      });
      const data = await res.json();
      setResult(res.ok ? { ok: true, message: data.message, devVerifyUrl: data.devVerifyUrl } : { ok: false, message: data.error ?? "Something went wrong." });
    } catch {
      setResult({ ok: false, message: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">I&apos;m at GHC as something else</h1>
        <p className="text-sm text-stone-600 mt-1">
          Volunteer, booth staff, press, organizer, faculty… you meet more people than anyone. Get a QR intro card and
          a private log of everyone you meet.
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
          <Field label="Email" required hint="Private. Used only to verify you, never shown to anyone.">
            <TextInput type="email" value={realEmail} onChange={(e) => setRealEmail(e.target.value)} required />
          </Field>
          <Field label="LinkedIn URL" required hint="Public. How people you meet can reach you.">
            <TextInput value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} required placeholder="https://linkedin.com/in/you" />
          </Field>
          <Field label="At GHC, you are…" required>
            <div className="space-y-2">
              <RadioGroup options={[...OTHER_ROLES, "Other"] as const} value={role as (typeof OTHER_ROLES)[number] | "Other" | null} onChange={(v) => setRole(v)} />
              {role === "Other" && (
                <TextInput value={roleOther} onChange={(e) => setRoleOther(e.target.value)} placeholder="Tell us in a few words" maxLength={80} required />
              )}
            </div>
          </Field>
          <Field label="Organization" hint="Optional.">
            <TextInput value={organization} onChange={(e) => setOrganization(e.target.value)} maxLength={160} />
          </Field>
          <Field label="You're here for…" hint="Optional; helps if you opt into matching.">
            <CheckboxGroup options={OTHER_LOOKING_FOR} value={lookingFor} onChange={setLookingFor} />
          </Field>
          <Field label="Topics you care about" hint="Optional.">
            <div className="space-y-2">
              <CheckboxGroup options={INTERESTS} value={interests} onChange={setInterests} />
              <TagInput value={[]} onChange={(tags) => setInterests((cur) => [...new Set([...cur, ...tags])])} placeholder="Add your own, comma-separated" />
            </div>
          </Field>
          <Field label="Visible to attendees for matching?" hint="Optional; you can stay hidden and still use your card and people log.">
            <RadioGroup
              options={["yes", "no"] as const}
              value={contactVisible ? "yes" : "no"}
              onChange={(v) => setContactVisible(v === "yes")}
              labels={{ yes: "Yes, make me visible", no: "No, keep me hidden" }}
            />
          </Field>
          {result && !result.ok && <Notice kind="error">{result.message}</Notice>}
          <SubmitButton busy={busy}>Sign me up</SubmitButton>
          <p className="text-xs text-stone-500">
            Actually attending as a participant?{" "}
            <Link href="/attend" className="text-purple-800 underline">
              Take the full questionnaire
            </Link>{" "}
            for session and company matches.
          </p>
        </form>
      )}
    </div>
  );
}
