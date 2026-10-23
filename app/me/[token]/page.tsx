"use client";

// "My profile": who you are, a little context for the AI follow-up drafts and
// the people sort, the login password, and account deletion. Private to the
// owner via their access token. Replaced the GHC matching questionnaire when
// the app went general (devlog Phase 45).

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { Field, Notice, SubmitButton, TagInput, TextArea, TextInput } from "@/components/forms";
import { DeleteMyProfile } from "@/components/DeleteMyProfile";
import { TokenSaver } from "@/components/planner";

type Profile = {
  name: string;
  linkedinUrl: string;
  organization: string;
  freeTextGoal: string;
  topicsOfInterest: string[];
  skillsToHighlight: string[];
};

export default function MyProfilePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [loaded, setLoaded] = useState<"loading" | "ok" | "notfound">("loading");
  const [initial, setInitial] = useState<Profile | null>(null);
  const [formKey, setFormKey] = useState(0); // bump to remount the form with fresh initial (PDF import)
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfMsg, setPdfMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/me?token=${encodeURIComponent(token)}`);
      if (!res.ok) {
        setLoaded("notfound");
        return;
      }
      setInitial(await res.json());
      setFormKey((k) => k + 1);
      setLoaded("ok");
    })();
  }, [token]);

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
    const merge = (cur: string[] = [], add: string[] = []) => [...new Set([...cur, ...add.map((x) => x.trim()).filter(Boolean)])];
    setInitial((prev) =>
      prev && {
        ...prev,
        topicsOfInterest: merge(prev.topicsOfInterest, s.topicsOfInterest),
        skillsToHighlight: merge(prev.skillsToHighlight, s.skillsToHighlight),
        freeTextGoal: prev.freeTextGoal.trim() ? prev.freeTextGoal : (s.freeTextGoal ?? ""),
      }
    );
    setFormKey((k) => k + 1);
    setPdfMsg("Imported. Review below and save when it looks right.");
  }

  if (loaded === "loading") return <p className="text-sm text-stone-500 text-center py-12">Loading your profile…</p>;
  if (loaded === "notfound" || !initial)
    return (
      <div className="mx-auto max-w-md text-center py-12 space-y-2">
        <h1>Page not found</h1>
        <p className="text-sm text-stone-600">This link is invalid or the profile was deleted.</p>
      </div>
    );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <TokenSaver token={token} />
      <div>
        <Link href={`/people/${token}`} className="text-sm text-accent-800 underline">
          ← Back to my people
        </Link>
        <h1 className="mt-2">My profile</h1>
        <p className="text-sm text-stone-600 mt-1">
          Private to you. What you are working toward helps draft your follow-up messages and decide who to follow up
          with first. What people see when they scan you is set on{" "}
          <Link href={`/me/${token}/card`} className="text-accent-800 underline">
            your QR card
          </Link>
          .
        </p>
      </div>

      <div className="rounded-xl border border-accent-200 bg-accent-50/60 p-4 space-y-2">
        <p className="text-sm font-medium text-accent-900">Fill this from your LinkedIn</p>
        <p className="text-xs text-stone-600">
          On your LinkedIn profile: More → Save to PDF, then upload it here. We extract your topics and skills for you
          to review below, then discard the PDF. We never fetch LinkedIn directly.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="cursor-pointer rounded-lg border border-accent-300 bg-white px-3 py-1.5 text-sm text-accent-800 hover:border-accent-500">
            {pdfBusy ? "Reading PDF…" : "Import from LinkedIn PDF"}
            <input type="file" accept="application/pdf" className="hidden" disabled={pdfBusy} onChange={(e) => e.target.files?.[0] && importPdf(e.target.files[0])} />
          </label>
          {pdfMsg && <span className="text-xs text-stone-600">{pdfMsg}</span>}
        </div>
      </div>

      <ProfileForm key={formKey} token={token} initial={initial} />

      <PasswordSection token={token} />

      <div className="border-t border-stone-200 pt-6 text-sm">
        <DeleteMyProfile token={token} />
      </div>
    </div>
  );
}

function ProfileForm({ token, initial }: { token: string; initial: Profile }) {
  const [p, setP] = useState<Profile>(initial);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((cur) => ({ ...cur, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(`/api/me?token=${encodeURIComponent(token)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
      const data = await res.json();
      setResult(res.ok ? { ok: true, message: data.message } : { ok: false, message: data.error ?? "Something went wrong." });
    } catch {
      setResult({ ok: false, message: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label="Name" required>
        <TextInput value={p.name} onChange={(e) => set("name", e.target.value)} required maxLength={120} />
      </Field>
      <Field label="LinkedIn URL" required>
        <TextInput value={p.linkedinUrl} onChange={(e) => set("linkedinUrl", e.target.value)} required placeholder="https://linkedin.com/in/you" />
      </Field>
      <Field label="School or company" hint="Optional.">
        <TextInput value={p.organization} onChange={(e) => set("organization", e.target.value)} maxLength={160} />
      </Field>
      <Field label="What you're working toward" hint="Optional. e.g. a new-grad ML role, research collaborators, hiring two engineers.">
        <TextArea value={p.freeTextGoal} onChange={(e) => set("freeTextGoal", e.target.value)} maxLength={2000} />
      </Field>
      <Field label="Topics you care about" hint="Optional, comma-separated.">
        <TagInput value={p.topicsOfInterest} onChange={(v) => set("topicsOfInterest", v)} />
      </Field>
      <Field label="Skills to highlight" hint="Optional, comma-separated.">
        <TagInput value={p.skillsToHighlight} onChange={(v) => set("skillsToHighlight", v)} />
      </Field>
      {result && <Notice kind={result.ok ? "success" : "error"}>{result.message}</Notice>}
      <SubmitButton busy={busy}>Save profile</SubmitButton>
    </form>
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
        <h2>Account password</h2>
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
