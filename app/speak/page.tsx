"use client";

// Speaker flow (spec §2, option 2): search-first to avoid duplicates; claim
// an existing listing, or add yourself if genuinely not found.

import { useEffect, useState } from "react";
import { Field, Notice, RadioGroup, SubmitButton, TagInput, TextArea, TextInput } from "@/components/forms";

type SearchResult = { id: string; name: string; title: string | null; company: string | null; sessionTitles: string[]; claimed: boolean };
type Dupe = { id: string; name: string; company: string | null; sessionTitles: string[] };
const SESSION_TYPES = ["talk", "workshop", "panel"] as const;

export default function SpeakPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searched, setSearched] = useState(false);
  const [mode, setMode] = useState<"search" | "claim" | "add">("search");
  const [claimTarget, setClaimTarget] = useState<SearchResult | null>(null);

  // Debounced live search by name or session title. Short queries are reset
  // in the change handler (not the effect) to keep renders cascade-free.
  useEffect(() => {
    if (query.trim().length < 2) return;
    const t = setTimeout(async () => {
      const res = await fetch(`/api/search/speakers?q=${encodeURIComponent(query)}`);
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
        <h1 className="text-2xl font-bold">I&apos;m speaking or leading a workshop</h1>
        <p className="text-sm text-stone-600 mt-1">First, check whether you&apos;re already listed (we import the official session catalog).</p>
      </div>

      {mode === "search" && (
        <div className="space-y-4">
          <TextInput placeholder="Search your name or session title…" value={query} onChange={(e) => onQueryChange(e.target.value)} />
          {results.length > 0 && (
            <ul className="space-y-2">
              {results.map((r) => (
                <li key={r.id} className="rounded-lg border border-stone-200 bg-white p-4 flex items-start justify-between gap-4">
                  <div>
                    <p className="font-medium">{r.name}</p>
                    <p className="text-sm text-stone-600">{[r.title, r.company].filter(Boolean).join(" · ")}</p>
                    {r.sessionTitles.length > 0 && <p className="text-xs text-stone-500 mt-1">Sessions: {r.sessionTitles.join(" · ")}</p>}
                  </div>
                  {r.claimed ? (
                    <span className="shrink-0 text-xs text-green-700 bg-green-50 border border-green-200 rounded-full px-2 py-1">claimed</span>
                  ) : (
                    <button
                      className="shrink-0 rounded-lg bg-purple-700 px-3 py-1.5 text-sm text-white hover:bg-purple-800"
                      onClick={() => {
                        setClaimTarget(r);
                        setMode("claim");
                      }}
                    >
                      This is me
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {searched && (
            <button className="text-sm text-purple-800 underline" onClick={() => setMode("add")}>
              I&apos;m not listed. Add myself
            </button>
          )}
        </div>
      )}

      {mode === "claim" && claimTarget && <ClaimForm target={claimTarget} onBack={() => setMode("search")} />}
      {mode === "add" && <AddSpeakerForm onBack={() => setMode("search")} onClaim={(d) => { setClaimTarget({ ...d, title: null, claimed: false }); setMode("claim"); }} />}
    </div>
  );
}

function ClaimForm({ target, onBack }: { target: SearchResult | Dupe; onBack: () => void }) {
  const [realEmail, setRealEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; devVerifyUrl?: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/speakers/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ speakerId: target.id, realEmail, ...(linkedinUrl ? { linkedinUrl } : {}) }),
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
        Claiming listing for <strong>{target.name}</strong>. We&apos;ll email you a confirmation link to prove it&apos;s you.
        Using your company email address speeds up the identity check.
      </Notice>
      <Notice kind="error">
        <strong>Impersonation warning:</strong> claiming a listing that isn&apos;t yours is prohibited. Claims are
        reviewed, and impersonating another person leads to immediate removal, a ban from this service, and a report to
        the event organizers.
      </Notice>
      <Field label="Your email" required hint="Private: used for verification only, never shown publicly. Company email = faster approval.">
        <TextInput type="email" value={realEmail} onChange={(e) => setRealEmail(e.target.value)} required />
      </Field>
      <Field label="Your LinkedIn URL" hint="Public. Add it if your imported listing doesn't have one.">
        <TextInput value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://linkedin.com/in/you" />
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

function AddSpeakerForm({ onBack, onClaim }: { onBack: () => void; onClaim: (d: Dupe) => void }) {
  const [form, setForm] = useState({
    name: "",
    title: "",
    company: "",
    linkedinUrl: "",
    realEmail: "",
    sessionTitle: "",
    sessionAbstract: "",
    track: "",
    sessionTime: "",
    sessionLocation: "",
  });
  const [sessionType, setSessionType] = useState<(typeof SESSION_TYPES)[number] | null>(null);
  const [topics, setTopics] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; devVerifyUrl?: string } | null>(null);
  const [duplicates, setDuplicates] = useState<Dupe[]>([]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function submit(confirmNew: boolean) {
    if (!sessionType) {
      setResult({ ok: false, message: "Please pick a session type." });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/speakers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          title: form.title || undefined,
          company: form.company || undefined,
          track: form.track || undefined,
          sessionTime: form.sessionTime || undefined,
          sessionLocation: form.sessionLocation || undefined,
          sessionType,
          topics,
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
      <h2 className="font-semibold text-lg">Add yourself as a speaker</h2>
      <Field label="Name" required>
        <TextInput value={form.name} onChange={set("name")} required maxLength={120} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Title">
          <TextInput value={form.title} onChange={set("title")} maxLength={120} />
        </Field>
        <Field label="Company">
          <TextInput value={form.company} onChange={set("company")} maxLength={120} />
        </Field>
      </div>
      <Field label="LinkedIn URL" required hint="Public.">
        <TextInput value={form.linkedinUrl} onChange={set("linkedinUrl")} required placeholder="https://linkedin.com/in/you" />
      </Field>
      <Field label="Email" required hint="Private. Your listing goes live after you click the confirmation link.">
        <TextInput type="email" value={form.realEmail} onChange={set("realEmail")} required />
      </Field>
      <Field label="Session title" required>
        <TextInput value={form.sessionTitle} onChange={set("sessionTitle")} required maxLength={200} />
      </Field>
      <Field label="Session type" required>
        <RadioGroup options={SESSION_TYPES} value={sessionType} onChange={setSessionType} />
      </Field>
      <Field label="Session abstract" required>
        <TextArea value={form.sessionAbstract} onChange={set("sessionAbstract")} required maxLength={4000} rows={5} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Track">
          <TextInput value={form.track} onChange={set("track")} maxLength={120} />
        </Field>
        <Field label="Topics" hint="Comma-separated.">
          <TagInput value={topics} onChange={setTopics} />
        </Field>
        <Field label="Session time (if known)">
          <TextInput value={form.sessionTime} onChange={set("sessionTime")} maxLength={120} />
        </Field>
        <Field label="Location (if known)">
          <TextInput value={form.sessionLocation} onChange={set("sessionLocation")} maxLength={120} />
        </Field>
      </div>

      {duplicates.length > 0 && (
        <Notice kind="info">
          <p className="font-medium mb-2">Did you mean one of these existing listings?</p>
          <ul className="space-y-1 mb-3">
            {duplicates.map((d) => (
              <li key={d.id}>
                <button type="button" className="underline text-purple-800" onClick={() => onClaim(d)}>
                  {d.name}
                </button>{" "}
                {d.company && <span className="text-stone-600">({d.company})</span>}
                {d.sessionTitles.length > 0 && <span className="text-stone-500 text-xs">: {d.sessionTitles.join(" · ")}</span>}
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy} className="rounded bg-purple-700 px-3 py-1.5 text-white text-sm" onClick={() => submit(true)}>
            None of these. Create my new listing
          </button>
        </Notice>
      )}
      <Notice kind="error">
        <strong>Impersonation warning:</strong> adding yourself as someone you are not is prohibited. New speaker
        listings are identity-checked (automatic for company email addresses, manual review otherwise), and
        impersonation leads to removal, a ban, and a report to the event organizers.
      </Notice>
      {result && !result.ok && <Notice kind="error">{result.message}</Notice>}
      <div className="flex gap-3">
        <SubmitButton busy={busy}>Add me</SubmitButton>
        <button type="button" onClick={onBack} className="text-sm text-stone-600 underline">
          Back to search
        </button>
      </div>
    </form>
  );
}
