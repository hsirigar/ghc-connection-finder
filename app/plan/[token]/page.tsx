"use client";

// "My GHC plan": the attendee's private planner. Sessions to attend (with
// calendar export), people to meet, companies to visit, plus custom to-dos.
// Every item carries structured notes: talking points (what to say to them)
// and free notes. Private to the owner via their access token.

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { Notice, TextInput, inputClass } from "@/components/forms";
import { TokenSaver } from "@/components/planner";

type PlanItem = {
  id: string;
  entityType: "session" | "speaker" | "company" | "attendee" | "custom";
  entityId: string | null;
  title: string;
  subtitle: string;
  status: "planned" | "done";
  talkingPoints: string;
  notes: string;
  sessionTime?: string | null;
  sessionLocation?: string | null;
};

// Session times look like "Tuesday 2026-10-27 04:00 PM - 06:00 PM"
// (venue-local; end part present once the catalog publishes it).
function parseTimeRange(t: string | null | undefined): { start: Date; end: Date } | null {
  if (!t) return null;
  const m = t.match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)(?:\s*-\s*(\d{1,2}):(\d{2})\s*(AM|PM))?/i);
  if (!m) return null;
  const [, y, mo, d, hh, mm, ap, eh, em, eap] = m;
  const to24 = (h: string, ampm: string) => (Number(h) % 12) + (ampm.toUpperCase() === "PM" ? 12 : 0);
  const start = new Date(Number(y), Number(mo) - 1, Number(d), to24(hh, ap), Number(mm));
  const end = eh
    ? new Date(Number(y), Number(mo) - 1, Number(d), to24(eh, eap), Number(em))
    : new Date(start.getTime() + 75 * 60 * 1000); // default length until published
  return { start, end };
}

/** "Now / next" schedule: planned sessions with known times, soonest first. */
function buildSchedule(items: PlanItem[], now: Date) {
  const timed = items
    .filter((i) => i.entityType === "session" && i.status !== "done")
    .map((i) => ({ item: i, range: parseTimeRange(i.sessionTime) }))
    .filter((x): x is { item: PlanItem; range: { start: Date; end: Date } } => x.range !== null)
    .filter((x) => x.range.end.getTime() > now.getTime())
    .sort((a, b) => a.range.start.getTime() - b.range.start.getTime());
  return timed.map((x) => ({
    item: x.item,
    start: x.range.start,
    live: now >= x.range.start && now < x.range.end,
    soon: x.range.start > now && x.range.start.getTime() - now.getTime() < 2 * 60 * 60 * 1000,
  }));
}

// Three sections (attendees + speakers + booths are all "people to meet" -
// a booth visit is a conversation with a recruiter). Custom items = to-dos.
const SECTIONS: { types: PlanItem["entityType"][]; title: string; icon: string; accent: string; doneLabel: string; blurb: string }[] = [
  {
    types: ["session"],
    title: "Sessions I want to attend",
    icon: "🗓",
    accent: "border-accent-200",
    doneLabel: "attended",
    blurb: "Export these to your calendar so you never double-book.",
  },
  {
    types: ["attendee", "speaker", "company"],
    title: "People I want to meet",
    icon: "🤝",
    accent: "border-sky-200",
    doneLabel: "met",
    blurb: "Attendees, speakers, and booth conversations. Write your talking points beforehand; future-you will be grateful.",
  },
  {
    types: ["custom"],
    title: "To-do",
    icon: "✅",
    accent: "border-amber-200",
    doneLabel: "done",
    blurb: "Everything else: print resumes, book the shuttle, comfortable shoes.",
  },
];

export default function PlanPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [items, setItems] = useState<PlanItem[] | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/plan?token=${encodeURIComponent(token)}`);
      if (!res.ok) {
        setNotFound(true);
        return;
      }
      setItems((await res.json()).items);
    })();
  }, [token, reload]);

  async function patch(id: string, updates: Partial<PlanItem>) {
    await fetch(`/api/plan?token=${encodeURIComponent(token)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...updates }),
    });
  }

  async function remove(id: string) {
    await fetch(`/api/plan?token=${encodeURIComponent(token)}&id=${encodeURIComponent(id)}`, { method: "DELETE" });
    setItems((xs) => (xs ? xs.filter((x) => x.id !== id) : xs));
  }

  async function addCustom(e: React.FormEvent) {
    e.preventDefault();
    if (!customTitle.trim()) return;
    await fetch(`/api/plan?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entityType: "custom", title: customTitle.trim() }),
    });
    setCustomTitle("");
    setReload((r) => r + 1);
  }

  if (notFound)
    return (
      <div className="mx-auto max-w-md text-center py-12 space-y-2">
        <h1 className="text-xl font-semibold">Page not found</h1>
        <p className="text-sm text-stone-600">This link is invalid or the profile was deleted.</p>
      </div>
    );
  if (!items) return <p className="text-sm text-stone-500 text-center py-12">Loading your plan…</p>;

  const sessionCount = items.filter((i) => i.entityType === "session").length;
  const tbaCount = items.filter((i) => i.entityType === "session" && !parseTimeRange(i.sessionTime)).length;
  const doneCount = items.filter((i) => i.status === "done").length;
  const schedule = buildSchedule(items, new Date());

  return (
    <div className="space-y-8">
      <TokenSaver token={token} />
      <div className="rounded-xl bg-accent-50 border border-accent-100 p-6 space-y-2">
        <h1 className="text-2xl font-bold">My GHC plan</h1>
        <p className="text-sm text-stone-600">
          Private to you. Add items from your{" "}
          <Link href={`/matches/${token}`} className="underline text-accent-800">
            match page
          </Link>{" "}
          or anywhere in the directory. {items.length > 0 && `${doneCount}/${items.length} done.`}
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          {sessionCount > 0 && (
            <a
              href={`/api/plan/ics?token=${encodeURIComponent(token)}`}
              className="rounded-lg bg-accent-700 px-4 py-2 text-sm font-medium text-white hover:bg-accent-800"
            >
              Export sessions to calendar (.ics)
            </a>
          )}
          {tbaCount > 0 && (
            <span className="self-center text-xs text-stone-500">
              {tbaCount} session{tbaCount > 1 ? "s" : ""} awaiting a published time (GHC schedules closer to the
              event); they join the calendar export automatically.
            </span>
          )}
          <Link href={`/me/${token}/card`} className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm text-accent-800 hover:border-accent-400">
            My QR intro card
          </Link>
          <Link href={`/matches/${token}`} className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm text-accent-800 hover:border-accent-400">
            Back to matches
          </Link>
        </div>
      </div>

      {items.length === 0 && (
        <Notice kind="info">
          Your plan is empty. Head to your match page and hit &quot;Add to my plan&quot; on anything worth your time.
        </Notice>
      )}

      {schedule.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold">Now / next</h2>
            <p className="text-sm text-stone-500">Your upcoming planned sessions, soonest first. Live during the event.</p>
          </div>
          <div className="space-y-2">
            {schedule.slice(0, 5).map(({ item, start, live, soon }) => (
              <div
                key={item.id}
                className={`flex items-center gap-3 rounded-lg border px-4 py-3 ${live ? "border-green-400 bg-green-50" : soon ? "border-amber-300 bg-amber-50" : "border-stone-200 bg-white"}`}
              >
                {live && <span className="shrink-0 rounded-full bg-green-600 px-2 py-0.5 text-xs font-semibold text-white">NOW</span>}
                {soon && !live && <span className="shrink-0 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-white">NEXT</span>}
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{item.title}</p>
                  <p className="text-xs text-stone-500">
                    {start.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    {item.sessionLocation ? ` · ${item.sessionLocation}` : ""}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {SECTIONS.map((sec) => {
        const secItems = items.filter((i) => sec.types.includes(i.entityType));
        const isCustom = sec.types.includes("custom");
        if (secItems.length === 0 && !isCustom) return null;
        const secDone = secItems.filter((i) => i.status === "done").length;
        return (
          <section key={sec.title} className={`space-y-3 rounded-2xl border ${sec.accent} bg-white p-4`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">
                  {sec.icon} {sec.title}
                </h2>
                <p className="text-sm text-stone-500">{sec.blurb}</p>
              </div>
              {secItems.length > 0 && (
                <span className="shrink-0 rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-600">
                  {secDone}/{secItems.length} {sec.doneLabel}
                </span>
              )}
            </div>
            <div className="space-y-3">
              {secItems.map((item) => (
                <PlanCard key={item.id} item={item} doneLabel={sec.doneLabel} onPatch={patch} onRemove={remove} />
              ))}
            </div>
            {isCustom && (
              <form onSubmit={addCustom} className="flex gap-2">
                <TextInput placeholder="Add a to-do, e.g. print 10 resumes" value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} maxLength={200} />
                <button className="shrink-0 rounded-lg bg-accent-700 px-4 py-2 text-sm text-white hover:bg-accent-800">Add</button>
              </form>
            )}
          </section>
        );
      })}
    </div>
  );
}

function PlanCard({
  item,
  doneLabel,
  onPatch,
  onRemove,
}: {
  item: PlanItem;
  doneLabel: string;
  onPatch: (id: string, u: Partial<PlanItem>) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [done, setDone] = useState(item.status === "done");
  const [talkingPoints, setTalkingPoints] = useState(item.talkingPoints);
  const [notes, setNotes] = useState(item.notes);
  const [saved, setSaved] = useState(false);

  async function saveNotes() {
    await onPatch(item.id, { talkingPoints, notes });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  const detailHref =
    item.entityId && item.entityType !== "custom"
      ? item.entityType === "session"
        ? null // sessions live on their speaker's page; subtitle carries the info
        : `/directory/${item.entityType === "attendee" ? "attendees" : `${item.entityType}s`}/${item.entityId}`
      : null;

  return (
    <div className={`rounded-xl border p-4 shadow-sm ${done ? "border-green-200 bg-green-50/50" : "border-stone-200 bg-white"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`font-medium ${done ? "line-through text-stone-400" : ""}`}>
            {detailHref ? (
              <Link href={detailHref} className="text-accent-900 hover:underline">
                {item.title}
              </Link>
            ) : (
              item.title
            )}
            {item.entityType === "session" && !item.sessionTime && (
              <span className="ml-2 rounded-full bg-stone-100 text-stone-500 text-xs px-2 py-0.5 font-normal align-middle">
                time TBA
              </span>
            )}
          </p>
          {/* Live schedule beats the snapshot taken when the item was added. */}
          <p className="text-xs text-stone-500">
            {item.entityType === "session" && item.sessionTime
              ? `${item.sessionTime}${item.sessionLocation ? ` · ${item.sessionLocation}` : ""}`
              : item.subtitle}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 cursor-pointer text-stone-600">
            <input
              type="checkbox"
              checked={done}
              onChange={(e) => {
                setDone(e.target.checked);
                onPatch(item.id, { status: e.target.checked ? "done" : "planned" });
              }}
            />
            {doneLabel}
          </label>
          <button onClick={() => onRemove(item.id)} className="text-red-600 underline">
            remove
          </button>
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="text-xs font-medium text-stone-600">What I want to talk about / ask</span>
          <textarea
            rows={2}
            className={inputClass}
            value={talkingPoints}
            onChange={(e) => setTalkingPoints(e.target.value)}
            onBlur={saveNotes}
            maxLength={2000}
            placeholder="e.g. ask how they broke into ML infra; mention my capstone project"
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-stone-600">Notes</span>
          <textarea
            rows={2}
            className={inputClass}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={saveNotes}
            maxLength={4000}
            placeholder="anything: follow-ups, what they said, where you left off"
          />
        </label>
      </div>
      {saved && <p className="text-xs text-green-700 mt-1">Saved ✓</p>}
    </div>
  );
}
