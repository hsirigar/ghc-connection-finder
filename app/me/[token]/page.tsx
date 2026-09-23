"use client";

// "My profile": view and edit the full questionnaire (shared component with
// signup), import from a LinkedIn PDF, and manage the account password.
// Private to the owner via their access token; saving recomputes matches.

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { Field, Notice, SubmitButton, TextInput } from "@/components/forms";
import { AttendeeQuestionnaire, type QuestionnaireInitial, type QuestionnairePayload } from "@/components/AttendeeQuestionnaire";

export default function MyProfilePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [loaded, setLoaded] = useState<"loading" | "ok" | "notfound">("loading");
  const [initial, setInitial] = useState<QuestionnaireInitial>({});
  const [formKey, setFormKey] = useState(0); // bump to remount the form with fresh initial (PDF import)
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfMsg, setPdfMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/me?token=${encodeURIComponent(token)}`);
      if (!res.ok) {
        setLoaded("notfound");
        return;
      }
      const d = await res.json();
      setInitial(d);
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
    setInitial((prev) => ({
      ...prev,
      topicsOfInterest: merge(prev.topicsOfInterest, s.topicsOfInterest),
      skillsToHighlight: merge(prev.skillsToHighlight, s.skillsToHighlight),
      freeTextGoal: prev.freeTextGoal?.trim() ? prev.freeTextGoal : (s.freeTextGoal ?? ""),
    }));
    setFormKey((k) => k + 1);
    setPdfMsg("Imported. Review below and save when it looks right. (Heads up: the import refreshed the form.)");
  }

  async function submit(payload: QuestionnairePayload) {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(`/api/me?token=${encodeURIComponent(token)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setResult(res.ok ? { ok: true, message: data.message } : { ok: false, message: data.error ?? "Something went wrong." });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setResult({ ok: false, message: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  if (loaded === "loading") return <p className="text-sm text-stone-500 text-center py-12">Loading your profile…</p>;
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
        <Link href={`/matches/${token}`} className="text-sm text-accent-800 underline">
          ← Back to my matches
        </Link>
        <h1 className="text-2xl font-bold mt-2">My profile</h1>
        <p className="text-sm text-stone-600 mt-1">
          Private to you; other attendees never see these (except the two fields marked as shared). Save and your
          matches recompute immediately.
        </p>
      </div>

      {result && <Notice kind={result.ok ? "success" : "error"}>{result.message}</Notice>}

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

      <AttendeeQuestionnaire
        key={formKey}
        askEmail={false}
        initial={initial}
        busy={busy}
        submitLabel="Save & refresh my matches"
        onSubmit={submit}
      />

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
