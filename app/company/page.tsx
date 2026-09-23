"use client";

// Company recruiting flow (spec §2, option 3): search by company name first
// to avoid duplicate entries; claim or add.

import { useEffect, useState } from "react";
import { CheckboxGroup, Field, Notice, SubmitButton, TagInput, TextArea, TextInput } from "@/components/forms";

type SearchResult = { id: string; name: string; website: string; boothLocation: string | null; claimed: boolean };
type Dupe = { id: string; name: string; website: string };
const SENIORITY = ["intern", "new_grad", "1-3_yrs", "senior", "other"] as const;

export default function CompanyPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searched, setSearched] = useState(false);
  const [mode, setMode] = useState<"search" | "claim" | "add">("search");
  const [claimTarget, setClaimTarget] = useState<{ id: string; name: string } | null>(null);

  // Debounced live search; short-query reset happens in the change handler
  // (not the effect) to keep renders cascade-free.
  useEffect(() => {
    if (query.trim().length < 2) return;
    const t = setTimeout(async () => {
      const res = await fetch(`/api/search/companies?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      setResults(data.results ?? []);
      setSearched(true);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  function onQueryChange(v: string) {
    setQuery(v);
    if (v.trim().length < 2) {
      setResults([]);
      setSearched(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">My company is recruiting at GHC</h1>
        <p className="text-sm text-stone-600 mt-1">First, search for your company. It may already be listed.</p>
      </div>

      {mode === "search" && (
        <div className="space-y-4">
          <TextInput placeholder="Search company name…" value={query} onChange={(e) => onQueryChange(e.target.value)} />
          {results.length > 0 && (
            <ul className="space-y-2">
              {results.map((r) => (
                <li key={r.id} className="rounded-lg border border-stone-200 bg-white p-4 flex items-start justify-between gap-4">
                  <div>
                    <p className="font-medium">{r.name}</p>
                    <p className="text-sm text-stone-600">{r.website}</p>
                  </div>
                  {r.claimed ? (
                    <span className="shrink-0 text-xs text-green-700 bg-green-50 border border-green-200 rounded-full px-2 py-1">claimed</span>
                  ) : (
                    <button
                      className="shrink-0 rounded-lg bg-accent-700 px-3 py-1.5 text-sm text-white hover:bg-accent-800"
                      onClick={() => {
                        setClaimTarget(r);
                        setMode("claim");
                      }}
                    >
                      This is us
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {searched && (
            <button className="text-sm text-accent-800 underline" onClick={() => setMode("add")}>
              Not listed. Add my company
            </button>
          )}
        </div>
      )}

      {mode === "claim" && claimTarget && <ClaimCompanyForm target={claimTarget} onBack={() => setMode("search")} />}
      {mode === "add" && (
        <AddCompanyForm
          onBack={() => setMode("search")}
          onClaim={(d) => {
            setClaimTarget(d);
            setMode("claim");
          }}
        />
      )}
    </div>
  );
}

function ClaimCompanyForm({ target, onBack }: { target: { id: string; name: string }; onBack: () => void }) {
  const [contactName, setContactName] = useState("");
  const [realEmail, setRealEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; devVerifyUrl?: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/companies/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId: target.id, contactName, realEmail }),
      });
      const data = await res.json();
      setResult(res.ok ? { ok: true, message: data.message, devVerifyUrl: data.devVerifyUrl } : { ok: false, message: data.error });
    } catch {
      setResult({ ok: false, message: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  if (result?.ok)
    return (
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
    );
  return (
    <form onSubmit={submit} className="space-y-5">
      <Notice kind="info">
        Claiming <strong>{target.name}</strong>. We&apos;ll email a confirmation link to verify.
      </Notice>
      <Field label="Your name" required hint="Internal contact for this listing.">
        <TextInput value={contactName} onChange={(e) => setContactName(e.target.value)} required maxLength={120} />
      </Field>
      <Field label="Your work email" required hint="Private. Used for verification only.">
        <TextInput type="email" value={realEmail} onChange={(e) => setRealEmail(e.target.value)} required />
      </Field>
      {result && !result.ok && <Notice kind="error">{result.message}</Notice>}
      <div className="flex gap-3">
        <SubmitButton busy={busy}>Claim listing</SubmitButton>
        <button type="button" onClick={onBack} className="text-sm text-stone-600 underline">
          Back to search
        </button>
      </div>
    </form>
  );
}

function AddCompanyForm({ onBack, onClaim }: { onBack: () => void; onClaim: (d: Dupe) => void }) {
  const [form, setForm] = useState({
    name: "",
    companyLinkedin: "",
    companyWebsite: "",
    boothLocation: "",
    prepNotes: "",
    contactName: "",
    realEmail: "",
  });
  const [rolesHiring, setRolesHiring] = useState<string[]>([]);
  const [seniorityLevels, setSeniorityLevels] = useState<(typeof SENIORITY)[number][]>([]);
  const [focusAreas, setFocusAreas] = useState<string[]>([]);
  const [skillsSought, setSkillsSought] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; devVerifyUrl?: string } | null>(null);
  const [duplicates, setDuplicates] = useState<Dupe[]>([]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function submit(confirmNew: boolean) {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          boothLocation: form.boothLocation || undefined,
          prepNotes: form.prepNotes || undefined,
          rolesHiring,
          seniorityLevels,
          focusAreas,
          skillsSought,
          confirmNew,
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.duplicates) {
        setDuplicates(data.duplicates);
      } else {
        setResult(res.ok ? { ok: true, message: data.message, devVerifyUrl: data.devVerifyUrl } : { ok: false, message: data.error });
        setDuplicates([]);
      }
    } catch {
      setResult({ ok: false, message: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  if (result?.ok)
    return (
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
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
      className="space-y-5"
    >
      <h2 className="font-semibold text-lg">Add your company</h2>
      <Field label="Company name" required>
        <TextInput value={form.name} onChange={set("name")} required maxLength={120} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Company LinkedIn" required>
          <TextInput value={form.companyLinkedin} onChange={set("companyLinkedin")} required placeholder="https://linkedin.com/company/…" />
        </Field>
        <Field label="Company website" required>
          <TextInput value={form.companyWebsite} onChange={set("companyWebsite")} required placeholder="https://…" />
        </Field>
      </div>
      <Field label="Booth location (if known)">
        <TextInput value={form.boothLocation} onChange={set("boothLocation")} maxLength={120} />
      </Field>
      <Field label="Roles you're hiring for" hint="Comma-separated, e.g. New Grad SWE, Data Science Intern.">
        <TagInput value={rolesHiring} onChange={setRolesHiring} placeholder="New Grad SWE, Data Science Intern" />
      </Field>
      <Field label="Seniority levels">
        <CheckboxGroup options={SENIORITY} value={seniorityLevels} onChange={setSeniorityLevels} labels={{ "1-3_yrs": "1-3 yrs", new_grad: "new grad" }} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Focus areas" hint="Comma-separated.">
          <TagInput value={focusAreas} onChange={setFocusAreas} placeholder="backend, ML, security" />
        </Field>
        <Field label="Skills you look for" hint="Comma-separated.">
          <TagInput value={skillsSought} onChange={setSkillsSought} placeholder="Python, distributed systems" />
        </Field>
      </div>
      <Field label="Prep notes for candidates (optional)" hint="What should someone know before talking to you?">
        <TextArea value={form.prepNotes} onChange={set("prepNotes")} maxLength={2000} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Contact name" required hint="Internal contact for this listing.">
          <TextInput value={form.contactName} onChange={set("contactName")} required maxLength={120} />
        </Field>
        <Field label="Contact email" required hint="Private. Used for verification only.">
          <TextInput type="email" value={form.realEmail} onChange={set("realEmail")} required />
        </Field>
      </div>

      {duplicates.length > 0 && (
        <Notice kind="info">
          <p className="font-medium mb-2">Did you mean one of these existing companies?</p>
          <ul className="space-y-1 mb-3">
            {duplicates.map((d) => (
              <li key={d.id}>
                <button type="button" className="underline text-accent-800" onClick={() => onClaim(d)}>
                  {d.name}
                </button>{" "}
                <span className="text-stone-500 text-xs">{d.website}</span>
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy} className="rounded bg-accent-700 px-3 py-1.5 text-white text-sm" onClick={() => submit(true)}>
            None of these. Create a new listing
          </button>
        </Notice>
      )}
      {result && !result.ok && <Notice kind="error">{result.message}</Notice>}
      <div className="flex gap-3">
        <SubmitButton busy={busy}>Add company</SubmitButton>
        <button type="button" onClick={onBack} className="text-sm text-stone-600 underline">
          Back to search
        </button>
      </div>
    </form>
  );
}
