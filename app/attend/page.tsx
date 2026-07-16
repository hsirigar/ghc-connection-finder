"use client";

// Attendee questionnaire (spec §3): core questions for everyone, plus a
// branch for students and career switchers.

import { useState } from "react";
import {
  CheckboxGroup,
  Field,
  Notice,
  RadioGroup,
  SubmitButton,
  TagInput,
  TextArea,
  TextInput,
} from "@/components/forms";
import { EventRolePicker, eventRoleValue, type EventRoleChoice } from "@/components/EventRolePicker";

const ROLE_TYPES = ["student", "early_career", "experienced", "career_switcher"] as const;
const GOALS = ["mentorship", "job", "networking", "cofounder", "learning", "other"] as const;
const ROLES_SEEKING = ["internship", "new_grad", "other"] as const;

type RoleType = (typeof ROLE_TYPES)[number];

export default function AttendPage() {
  const [name, setName] = useState("");
  const [realEmail, setRealEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [contactVisible, setContactVisible] = useState(false);
  const [roleType, setRoleType] = useState<RoleType | null>(null);
  const [eventRoleChoice, setEventRoleChoice] = useState<EventRoleChoice | null>(null);
  const [eventRoleOther, setEventRoleOther] = useState("");
  const [goals, setGoals] = useState<(typeof GOALS)[number][]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [freeTextGoal, setFreeTextGoal] = useState("");
  const [rolesSeeking, setRolesSeeking] = useState<(typeof ROLES_SEEKING)[number][]>([]);
  const [skills, setSkills] = useState<string[]>([]);
  const [freeTextExtra, setFreeTextExtra] = useState("");

  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; devVerifyUrl?: string } | null>(null);

  const isStudentBranch = roleType === "student" || roleType === "career_switcher";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!roleType) {
      setResult({ ok: false, message: "Please pick a role type." });
      return;
    }
    const eventRole = eventRoleValue(eventRoleChoice, eventRoleOther);
    if (!eventRole) {
      setResult({ ok: false, message: "Please tell us if you're an attendee, speaker, or other." });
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
          contactVisible,
          roleType,
          eventRole,
          goals,
          topicsOfInterest: topics,
          freeTextGoal,
          ...(isStudentBranch
            ? { rolesSeeking, skillsToHighlight: skills, freeTextExtra }
            : {}),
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
        <h1 className="text-2xl font-bold">Get your GHC matches</h1>
        <p className="text-sm text-stone-600 mt-1">
          Takes ~3 minutes. You&apos;ll get a link to your personal match page after verifying your email.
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

          <Field label="Email" required hint="Private. Used only to verify you and send your match link, never shown to anyone.">
            <TextInput type="email" value={realEmail} onChange={(e) => setRealEmail(e.target.value)} required />
          </Field>

          <Field label="LinkedIn URL" required hint="Public. This is how matches will reach you.">
            <TextInput value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} required placeholder="https://linkedin.com/in/you" />
          </Field>

          <Field label="Make my profile visible to other attendees for matching?" hint="Only mutually-visible attendees are matched with each other. You can stay invisible and still get session/company matches.">
            <RadioGroup
              options={["yes", "no"] as const}
              value={contactVisible ? "yes" : "no"}
              onChange={(v) => setContactVisible(v === "yes")}
              labels={{ yes: "Yes, make me visible", no: "No, keep me hidden" }}
            />
          </Field>

          <EventRolePicker choice={eventRoleChoice} otherText={eventRoleOther} onChoice={setEventRoleChoice} onOtherText={setEventRoleOther} />

          <Field label="Which best describes you?" required>
            <RadioGroup
              options={ROLE_TYPES}
              value={roleType}
              onChange={setRoleType}
              labels={{ early_career: "early career (1-5 yrs)", career_switcher: "career switcher" }}
            />
          </Field>

          <Field label="What are you hoping to get out of GHC?" hint="Pick all that apply.">
            <CheckboxGroup options={GOALS} value={goals} onChange={setGoals} />
          </Field>

          <Field label="Topics / tracks you're interested in" hint="Comma-separated.">
            <TagInput value={topics} onChange={setTopics} />
          </Field>

          <Field label="In your own words, what are you hoping to get out of GHC this year?">
            <TextArea value={freeTextGoal} onChange={(e) => setFreeTextGoal(e.target.value)} maxLength={2000} />
          </Field>

          {isStudentBranch && (
            <div className="space-y-5 rounded-xl border border-purple-200 bg-purple-50/50 p-4">
              <p className="text-sm font-medium text-purple-900">A few more questions to match you with recruiting companies:</p>
              <Field label="What roles are you seeking?">
                <CheckboxGroup options={ROLES_SEEKING} value={rolesSeeking} onChange={setRolesSeeking} labels={{ new_grad: "new grad" }} />
              </Field>
              <Field label="Skills or projects you want to highlight" hint="Comma-separated.">
                <TagInput value={skills} onChange={setSkills} placeholder="e.g. Python, React, my capstone recommender system" />
              </Field>
              <Field label="Anything else about your current work or interests? (optional)">
                <TextArea value={freeTextExtra} onChange={(e) => setFreeTextExtra(e.target.value)} maxLength={2000} />
              </Field>
            </div>
          )}

          {result && !result.ok && <Notice kind="error">{result.message}</Notice>}
          <SubmitButton busy={busy}>Get my matches</SubmitButton>
        </form>
      )}
    </div>
  );
}
