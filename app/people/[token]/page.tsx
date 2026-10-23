"use client";

// "My people": the relationship-memory hub. Prioritized follow-ups, per-event
// debrief, natural-language search, and the list of people you've met. Private
// to the owner via their access token. See MEMORY-LAYER-SPEC.md.

import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { Field, Notice, RadioGroup, SubmitButton, TextInput, inputClass } from "@/components/forms";
import { TokenSaver } from "@/components/planner";
import { getLastEvent, setLastEvent } from "@/components/lastEvent";

const ROLES = ["student", "recruiter", "engineer", "founder", "manager", "researcher", "other"] as const;

type ContactRow = {
  id: string;
  name: string;
  company: string | null;
  roleLabel: string | null;
  eventName: string;
  interactionCount: number;
  openFollowUps: number;
  lastNote: string;
};
type FollowUpRow = { id: string; contactId: string; contactName: string; reason: string; channel: string; draftMessage: string; dueAt: string | null };
type Summary = { eventName: string; total: number; roleCounts: Record<string, number>; notFollowedUp: number; narrative: string | null };

export default function PeopleHub({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  // Which event the debrief covers; "" lets the server pick the most recent.
  const [summaryEvent, setSummaryEvent] = useState("");
  const [loaded, setLoaded] = useState<"loading" | "ok" | "notfound">("loading");
  const [reload, setReload] = useState(0);

  // Add-someone form
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState<(typeof ROLES)[number] | null>(null);
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [eventName, setEventName] = useState("");
  const [busy, setBusy] = useState(false);

  // Search
  const [query, setQuery] = useState("");
  const [matchIds, setMatchIds] = useState<string[] | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/people?token=${encodeURIComponent(token)}`);
      if (!res.ok) {
        setLoaded("notfound");
        return;
      }
      const d = await res.json();
      setContacts(d.contacts);
      setFollowUps(d.followUps);
      setEvents(d.events ?? []);
      setLoaded("ok");
    })();
  }, [token, reload]);

  useEffect(() => {
    (async () => {
      const q = summaryEvent ? `&event=${encodeURIComponent(summaryEvent)}` : "";
      const s = await fetch(`/api/people/summary?token=${encodeURIComponent(token)}${q}`);
      if (s.ok) setSummary(await s.json());
    })();
  }, [token, reload, summaryEvent]);

  function openAdd() {
    // Prefill with the event you last tagged on this device: at a
    // conference, every person you add that day is from the same one.
    if (!showAdd) setEventName(getLastEvent());
    setShowAdd((v) => !v);
  }

  const refresh = useCallback(() => setReload((r) => r + 1), []);

  async function addContact(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    await fetch(`/api/people?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        company: company || undefined,
        roleLabel: role ?? undefined,
        linkedinUrl: linkedinUrl || undefined,
        eventName: eventName.trim() || undefined,
      }),
    });
    setBusy(false);
    setLastEvent(eventName);
    setName("");
    setCompany("");
    setRole(null);
    setLinkedinUrl("");
    setShowAdd(false);
    refresh();
  }

  async function setFollowUpStatus(id: string, status: "done" | "snoozed") {
    await fetch(`/api/people/followups?token=${encodeURIComponent(token)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    setFollowUps((xs) => xs.filter((f) => f.id !== id));
  }

  async function runSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) {
      setMatchIds(null);
      return;
    }
    setSearching(true);
    const res = await fetch(`/api/people/search?token=${encodeURIComponent(token)}&q=${encodeURIComponent(query)}`);
    const d = await res.json();
    setSearching(false);
    setMatchIds(res.ok ? d.ids : []);
  }

  if (loaded === "loading") return <p className="text-sm text-stone-500 text-center py-12">Loading your people…</p>;
  if (loaded === "notfound")
    return (
      <div className="mx-auto max-w-md text-center py-12 space-y-2">
        <h1>Page not found</h1>
        <p className="text-sm text-stone-600">This link is invalid or the profile was deleted.</p>
      </div>
    );

  const shown = matchIds ? contacts.filter((c) => matchIds.includes(c.id)) : contacts;

  return (
    <div className="space-y-8">
      <TokenSaver token={token} />
      <div className="rounded-xl bg-accent-50 border border-accent-100 p-6">
        <h1>My people</h1>
        <p className="text-sm text-stone-600 mt-1">
          Everyone you meet at conferences, what you discussed, and who to follow up with. Private to you.
        </p>
        <button onClick={openAdd} className="mt-3 rounded-lg bg-accent-700 px-4 py-2 text-sm font-medium text-white hover:bg-accent-800">
          ＋ Add someone I met
        </button>
      </div>

      {showAdd && (
        <form onSubmit={addContact} className="rounded-xl border border-stone-200 bg-white p-5 space-y-4">
          <Field label="Name" required>
            <TextInput value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company">
              <TextInput value={company} onChange={(e) => setCompany(e.target.value)} maxLength={120} />
            </Field>
            <Field label="LinkedIn (optional)">
              <TextInput value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://linkedin.com/in/…" />
            </Field>
          </div>
          <Field label="Where you met" hint="Optional. Remembered on this device for the next person you add.">
            <TextInput
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              maxLength={80}
              placeholder="e.g. ODSC West 2026"
              list="people-events"
            />
            <datalist id="people-events">
              {events.map((ev) => (
                <option key={ev} value={ev} />
              ))}
            </datalist>
          </Field>
          <Field label="They are a…">
            <RadioGroup options={ROLES} value={role} onChange={setRole} labels={{ engineer: "engineer" }} />
          </Field>
          <SubmitButton busy={busy}>Add &amp; open their page</SubmitButton>
        </form>
      )}

      {/* Follow-ups */}
      <section className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
        <h2 className="text-lg font-semibold text-amber-900">✅ To follow up ({followUps.length})</h2>
        {followUps.length === 0 ? (
          <p className="text-sm text-stone-500">Nothing pending. Add notes on people you meet and follow-ups appear here.</p>
        ) : (
          <div className="space-y-2">
            {followUps.map((f) => (
              <div key={f.id} className="rounded-lg border border-stone-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/people/${token}/${f.contactId}`} className="font-medium text-accent-900 hover:underline">
                      {f.contactName}
                    </Link>
                    <p className="text-sm text-stone-600">{f.reason}</p>
                    {f.draftMessage && <p className="text-xs text-stone-500 mt-1 italic">Draft: {f.draftMessage}</p>}
                    <p className="text-xs text-stone-400 mt-0.5">
                      {[f.channel, f.dueAt ? new Date(f.dueAt).toLocaleDateString() : null].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2 text-xs">
                    <button onClick={() => setFollowUpStatus(f.id, "done")} className="rounded bg-green-600 px-2 py-1 text-white">
                      done
                    </button>
                    <button onClick={() => setFollowUpStatus(f.id, "snoozed")} className="text-stone-500 underline">
                      snooze
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Per-event debrief */}
      {summary && summary.total > 0 && (
        <section className="rounded-xl border border-stone-200 bg-white p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-stone-700">📊 {summary.eventName}</h2>
            {events.length > 1 && (
              <select
                aria-label="Event to debrief"
                value={summary.eventName}
                onChange={(e) => setSummaryEvent(e.target.value)}
                className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-sm"
              >
                {events.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            {Object.entries(summary.roleCounts).map(([r, n]) => (
              <span key={r} className="rounded-full bg-accent-100 text-accent-800 px-3 py-1">
                {n} {r}
                {n > 1 ? "s" : ""}
              </span>
            ))}
            <span className="rounded-full bg-amber-100 text-amber-800 px-3 py-1">{summary.notFollowedUp} not yet followed up</span>
          </div>
          {summary.narrative && <p className="text-sm text-stone-600">{summary.narrative}</p>}
        </section>
      )}


      {/* People list + search */}
      <section className="space-y-3">
        <h2>👥 People ({contacts.length})</h2>
        <form onSubmit={runSearch} className="flex gap-2">
          <input
            className={inputClass}
            placeholder={`Ask: "interested in healthcare AI", "people I haven't followed up"…`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!e.target.value) setMatchIds(null);
            }}
          />
          <button className="shrink-0 rounded-lg border border-stone-300 bg-white px-4 text-sm text-accent-800 hover:border-accent-400" disabled={searching}>
            {searching ? "…" : "Search"}
          </button>
        </form>
        {matchIds && <p className="text-xs text-stone-500">{shown.length} match this search. <button onClick={() => { setMatchIds(null); setQuery(""); }} className="underline">clear</button></p>}
        {contacts.length === 0 && <Notice kind="info">No one yet. Tap &quot;Add someone I met&quot; after your next conversation.</Notice>}
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map((c) => (
            <Link key={c.id} href={`/people/${token}/${c.id}`} className="block rounded-xl border border-stone-200 bg-white p-4 hover:border-accent-400 transition">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-accent-900">{c.name}</p>
                  <p className="text-xs text-stone-500">{[c.roleLabel, c.company, c.eventName].filter(Boolean).join(" · ")}</p>
                </div>
                {c.openFollowUps > 0 && <span className="shrink-0 rounded-full bg-amber-100 text-amber-800 text-xs px-2 py-0.5">{c.openFollowUps} to do</span>}
              </div>
              {c.lastNote && <p className="text-sm text-stone-600 mt-2 line-clamp-2">{c.lastNote}</p>}
              <p className="text-xs text-stone-400 mt-1">{c.interactionCount} note{c.interactionCount === 1 ? "" : "s"}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
