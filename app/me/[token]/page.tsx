"use client";

// "My answers" page: the attendee's private questionnaire, viewable and
// editable only via their secret access token. Email is fixed (verified
// identity); everything else can change and re-triggers matching.

import Link from "next/link";
import { use, useEffect, useState } from "react";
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
import { EventRolePicker, eventRoleToState, eventRoleValue, type EventRoleChoice } from "@/components/EventRolePicker";

const ROLE_TYPES = ["student", "early_career", "experienced", "career_switcher"] as const;
const GOALS = ["mentorship", "job", "networking", "cofounder", "learning", "other"] as const;
const ROLES_SEEKING = ["internship", "new_grad", "other"] as const;

type RoleType = (typeof ROLE_TYPES)[number];

export default function MyAnswersPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [loaded, setLoaded] = useState<"loading" | "ok" | "notfound">("loading");

  const [name, setName] = useState("");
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
  const [tagKey, setTagKey] = useState(0); // remounts TagInputs after async prefill

  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfMsg, setPdfMsg] = useState<string | null>(null);

  async function importPdf(file: File) {
    setPdfBusy(true);
    setPdfMsg(null);
    const fd = new FormData();
    fd.set("file", file);
    const res = await fetch(`/api/me/linkedin-pdf?token=${encodeURIComponent(token)}`, { method: "POST", body: fd });
    const d = await res.json();
    setPdfBusy(false);
    if (!res.ok) {
      setPdfMsg(d.error);
      return;
    }
    const s = d.suggestions as { topicsOfInterest: string[]; skillsToHighlight: string[]; freeTextGoal: string };
    const merge = (cur: string[], add: string[]) => [...new Set([...cur, ...add.map((x) => x.trim()).filter(Boolean)])];
    setTopics((cur) => merge(cur, s.topicsOfInterest ?? []));
    setSkills((cur) => merge(cur, s.skillsToHighlight ?? []));
    setFreeTextGoal((cur) => cur.trim() || s.freeTextGoal || "");
    setTagKey((k) => k + 1); // remount TagInputs so prefilled tags show
    setPdfMsg("Imported. Review below and save when it looks right.");
  }

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/me?token=${encodeURIComponent(token)}`);
      if (!res.ok) {
        setLoaded("notfound");
        return;
      }
      const d = await res.json();
      setName(d.name);
      setLinkedinUrl(d.linkedinUrl);
      setContactVisible(d.contactVisible);
      setRoleType(d.roleType);
      const er = eventRoleToState(d.eventRole);
      setEventRoleChoice(er.choice);
      setEventRoleOther(er.other);
      setGoals(d.goals);
      setTopics(d.topicsOfInterest);
      setFreeTextGoal(d.freeTextGoal);
      setRolesSeeking(d.rolesSeeking);
      setSkills(d.skillsToHighlight);
      setFreeTextExtra(d.freeTextExtra);
      setTagKey((k) => k + 1);
      setLoaded("ok");
    })();
  }, [token]);

  const isStudentBranch = roleType === "student" || roleType === "career_switcher";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!roleType) return;
    const eventRole = eventRoleValue(eventRoleChoice, eventRoleOther);
    if (!eventRole) {
      setResult({ ok: false, message: "Please tell us if you're an attendee, speaker, or other." });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(`/api/me?token=${encodeURIComponent(token)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          linkedinUrl,
          contactVisible,
          roleType,
          eventRole,
          goals,
          topicsOfInterest: topics,
          freeTextGoal,
          ...(isStudentBranch ? { rolesSeeking, skillsToHighlight: skills, freeTextExtra } : {}),
        }),
      });
      const data = await res.json();
      setResult(res.ok ? { ok: true, message: data.message } : { ok: false, message: data.error ?? "Something went wrong." });
    } catch {
      setResult({ ok: false, message: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  if (loaded === "loading") return <p className="text-sm text-stone-500 text-center py-12">Loading your answers…</p>;
  if (loaded === "notfound")
    return (
      <div className="mx-auto max-w-md text-center py-12 space-y-2">
        <h1 className="text-xl font-semibold">Page not found</h1>
        <p className="text-sm text-stone-600">This link is invalid or the profile was deleted.</p>
      </div>
    );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href={`/matches/${token}`} className="text-sm text-purple-800 underline">
          ← Back to my matches
        </Link>
        <h1 className="text-2xl font-bold mt-2">My profile</h1>
        <p className="text-sm text-stone-600 mt-1">
          Private to you; other attendees never see these. Save changes and your matches recompute immediately.
        </p>
      </div>

      <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-4 space-y-2">
        <p className="text-sm font-medium text-purple-900">Fill this from your LinkedIn</p>
        <p className="text-xs text-stone-600">
          On your LinkedIn profile: More → Save to PDF, then upload it here. We extract your topics and skills for you
          to review below, then discard the PDF. We never fetch LinkedIn directly.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="cursor-pointer rounded-lg border border-purple-300 bg-white px-3 py-1.5 text-sm text-purple-800 hover:border-purple-500">
            {pdfBusy ? "Reading PDF…" : "Import from LinkedIn PDF"}
            <input type="file" accept="application/pdf" className="hidden" disabled={pdfBusy} onChange={(e) => e.target.files?.[0] && importPdf(e.target.files[0])} />
          </label>
          {pdfMsg && <span className="text-xs text-stone-600">{pdfMsg}</span>}
        </div>
      </div>

      <form onSubmit={submit} className="space-y-5">
        <Field label="Name" required>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        </Field>

        <Field label="LinkedIn URL" required hint="Public. This is how matches reach you.">
          <TextInput value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} required />
        </Field>

        <Field label="Visible to other attendees for matching?">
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

        <Field label="What are you hoping to get out of GHC?">
          <CheckboxGroup options={GOALS} value={goals} onChange={setGoals} />
        </Field>

        <Field label="Topics / tracks you're interested in" hint="Comma-separated.">
          <TagInput key={`t${tagKey}`} value={topics} onChange={setTopics} />
        </Field>

        <Field label="In your own words, what are you hoping to get out of GHC this year?">
          <TextArea value={freeTextGoal} onChange={(e) => setFreeTextGoal(e.target.value)} maxLength={2000} />
        </Field>

        {isStudentBranch && (
          <div className="space-y-5 rounded-xl border border-purple-200 bg-purple-50/50 p-4">
            <Field label="What roles are you seeking?">
              <CheckboxGroup options={ROLES_SEEKING} value={rolesSeeking} onChange={setRolesSeeking} labels={{ new_grad: "new grad" }} />
            </Field>
            <Field label="Skills or projects to highlight" hint="Comma-separated.">
              <TagInput key={`s${tagKey}`} value={skills} onChange={setSkills} />
            </Field>
            <Field label="Anything else about your current work or interests?">
              <TextArea value={freeTextExtra} onChange={(e) => setFreeTextExtra(e.target.value)} maxLength={2000} />
            </Field>
          </div>
        )}

        {result && <Notice kind={result.ok ? "success" : "error"}>{result.message}</Notice>}
        <SubmitButton busy={busy}>Save & refresh my matches</SubmitButton>
      </form>

      <PasswordSection token={token} />
    </div>
  );
}

// Set or change the login password. Possession of the access token (this
// page) is the identity proof, so no old password is needed.
function PasswordSection({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/auth/set-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    });
    const d = await res.json();
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: d.message } : { ok: false, text: d.error });
    if (res.ok) setPassword("");
  }

  return (
    <div className="border-t border-stone-200 pt-6 space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Account password</h2>
        <p className="text-sm text-stone-600">
          Lets you log in anytime at the Log in page with your email, no link needed. Setting a new one replaces the
          old.
        </p>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="New password" required hint="At least 8 characters.">
          <TextInput
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
            autoComplete="new-password"
          />
        </Field>
        {msg && <Notice kind={msg.ok ? "success" : "error"}>{msg.text}</Notice>}
        <SubmitButton busy={busy}>Save password</SubmitButton>
      </form>
    </div>
  );
}
