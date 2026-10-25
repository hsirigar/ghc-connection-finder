"use client";

// "My people": the relationship-memory hub. Prioritized follow-ups, per-event
// debrief, natural-language search, and the list of people you've met. Private
// to the owner via their access token. See MEMORY-LAYER-SPEC.md.
//
// Layout (devlog Phase 46): title and the one primary action on a single row,
// follow-ups capped at three with the rest behind "show all", and people as a
// single-column list of rows. The previous version was a stack of tinted boxes
// and two-column cards that each printed four lines; it read as noise.

import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { Field, RadioGroup, SubmitButton, TextInput, inputClass } from "@/components/forms";
import { TokenSaver } from "@/components/planner";
import { getLastEvent, setLastEvent } from "@/components/lastEvent";

const ROLES = ["student", "recruiter", "engineer", "founder", "manager", "researcher", "other"] as const;
// Enough to see what is pressing without the list pushing your people off
// the first screen.
const FOLLOWUPS_PREVIEW = 3;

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

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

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
  const [allFollowUps, setAllFollowUps] = useState(false);
  const [narrativeOpen, setNarrativeOpen] = useState(false);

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
  const visibleFollowUps = allFollowUps ? followUps : followUps.slice(0, FOLLOWUPS_PREVIEW);

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <TokenSaver token={token} />

      <header className="flex items-start justify-between gap-4">
        <div>
          <h1>My people</h1>
          <p className="mt-1 text-sm text-stone-500">Who you met, what you talked about, who to follow up with. Private to you.</p>
        </div>
        <button onClick={openAdd} className="shrink-0 rounded-lg bg-accent-700 px-4 py-2 text-sm font-medium text-white hover:bg-accent-800">
          {showAdd ? "Cancel" : "＋ Add"}
        </button>
      </header>

      {showAdd && (
        <form onSubmit={addContact} className="rounded-xl border border-stone-200 bg-white p-5 space-y-4">
          <Field label="Name" required>
            <TextInput value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoFocus />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company">
              <TextInput value={company} onChange={(e) => setCompany(e.target.value)} maxLength={120} />
            </Field>
            <Field label="Where you met">
              <TextInput value={eventName} onChange={(e) => setEventName(e.target.value)} maxLength={80} placeholder="e.g. ODSC West 2026" list="people-events" />
              <datalist id="people-events">
                {events.map((ev) => (
                  <option key={ev} value={ev} />
                ))}
              </datalist>
            </Field>
          </div>
          <Field label="LinkedIn (optional)">
            <TextInput value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://linkedin.com/in/…" />
          </Field>
          <Field label="They are a… (optional)">
            <RadioGroup options={ROLES} value={role} onChange={setRole} />
          </Field>
          <SubmitButton busy={busy}>Add person</SubmitButton>
        </form>
      )}

      {/* Follow-ups */}
      {followUps.length > 0 && (
        <section className="space-y-2">
          <h2>
            To follow up <span className="font-normal text-stone-400">({followUps.length})</span>
          </h2>
          <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
            {visibleFollowUps.map((f) => (
              <li key={f.id} className="flex items-start gap-3 p-3">
                <button
                  onClick={() => setFollowUpStatus(f.id, "done")}
                  aria-label={`Mark follow-up with ${f.contactName} done`}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border border-stone-400 hover:border-accent-600 hover:bg-accent-50"
                />
                <div className="min-w-0 flex-1 text-sm">
                  <Link href={`/people/${token}/${f.contactId}`} className="font-medium text-stone-900 hover:underline">
                    {f.contactName}
                  </Link>
                  <span className="text-stone-600">: {f.reason}</span>
                  {f.dueAt && <p className="text-xs text-stone-400">by {new Date(f.dueAt).toLocaleDateString()}</p>}
                </div>
                <button onClick={() => setFollowUpStatus(f.id, "snoozed")} className="shrink-0 text-xs text-stone-400 hover:text-stone-700">
                  Snooze
                </button>
              </li>
            ))}
          </ul>
          {followUps.length > FOLLOWUPS_PREVIEW && (
            <button onClick={() => setAllFollowUps((v) => !v)} className="text-xs font-medium text-accent-800 hover:underline">
              {allFollowUps ? "Show fewer" : `Show all ${followUps.length}`}
            </button>
          )}
        </section>
      )}

      {/* Per-event debrief */}
      {summary && summary.total > 0 && (
        <section className="space-y-1 rounded-xl bg-stone-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {events.length > 1 ? (
              <select
                aria-label="Event to debrief"
                value={summary.eventName}
                onChange={(e) => setSummaryEvent(e.target.value)}
                className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-sm font-medium"
              >
                {events.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
            ) : (
              <h3>{summary.eventName}</h3>
            )}
            <p className="text-xs text-stone-500">
              {summary.total} {summary.total === 1 ? "person" : "people"} · {summary.notFollowedUp} not followed up
            </p>
          </div>
          {/* The AI narrative runs to a paragraph; three lines is the gist. */}
          {summary.narrative && (
            <>
              <p className={`text-sm text-stone-600 ${narrativeOpen ? "" : "line-clamp-3"}`}>{summary.narrative}</p>
              <button onClick={() => setNarrativeOpen((v) => !v)} className="text-xs font-medium text-accent-800 hover:underline">
                {narrativeOpen ? "Less" : "More"}
              </button>
            </>
          )}
        </section>
      )}

      {/* People list + search */}
      <section className="space-y-3">
        <h2>
          People <span className="font-normal text-stone-400">({contacts.length})</span>
        </h2>
        {contacts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-500">
            No one yet. Tap <strong>＋ Add</strong> after your next conversation.
          </div>
        ) : (
          <>
            <form onSubmit={runSearch} className="flex gap-2">
              <input
                className={inputClass}
                placeholder={`Search, e.g. "works on healthcare AI"`}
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
            {matchIds && (
              <p className="text-xs text-stone-500">
                {shown.length} {shown.length === 1 ? "match" : "matches"}.{" "}
                <button
                  onClick={() => {
                    setMatchIds(null);
                    setQuery("");
                  }}
                  className="underline"
                >
                  Clear
                </button>
              </p>
            )}
            <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
              {shown.map((c) => (
                <li key={c.id}>
                  <Link href={`/people/${token}/${c.id}`} className="flex items-center gap-3 p-3 transition hover:bg-stone-50">
                    <div aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-100 text-sm font-semibold text-accent-800">
                      {initials(c.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-stone-900">{c.name}</p>
                      <p className="truncate text-xs text-stone-500">{[c.company, c.eventName].filter(Boolean).join(" · ") || c.lastNote || "No notes yet"}</p>
                    </div>
                    {c.openFollowUps > 0 && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{c.openFollowUps} to do</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
