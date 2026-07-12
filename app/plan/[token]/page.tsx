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
};

const SECTIONS: { type: PlanItem["entityType"]; title: string; doneLabel: string; blurb: string }[] = [
  { type: "session", title: "Sessions to attend", doneLabel: "attended", blurb: "Export these to your calendar so you never double-book." },
  { type: "attendee", title: "People to meet", doneLabel: "met", blurb: "Write your talking points before the event; future-you will be grateful." },
  { type: "speaker", title: "Speakers to catch", doneLabel: "talked", blurb: "Catch them right after their session; that's when they're most reachable." },
  { type: "company", title: "Booths to visit", doneLabel: "visited", blurb: "Prep notes from your match page are a good starting script." },
  { type: "custom", title: "My own to-dos", doneLabel: "done", blurb: "Anything else: print resumes, book the shuttle, pack comfortable shoes." },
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
  const doneCount = items.filter((i) => i.status === "done").length;

  return (
    <div className="space-y-8">
      <TokenSaver token={token} />
      <div className="rounded-xl bg-purple-50 border border-purple-100 p-6 space-y-2">
        <h1 className="text-2xl font-bold">My GHC plan</h1>
        <p className="text-sm text-stone-600">
          Private to you. Add items from your{" "}
          <Link href={`/matches/${token}`} className="underline text-purple-800">
            match page
          </Link>{" "}
          or anywhere in the directory. {items.length > 0 && `${doneCount}/${items.length} done.`}
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          {sessionCount > 0 && (
            <a
              href={`/api/plan/ics?token=${encodeURIComponent(token)}`}
              className="rounded-lg bg-purple-700 px-4 py-2 text-sm font-medium text-white hover:bg-purple-800"
            >
              Export sessions to calendar (.ics)
            </a>
          )}
          <Link href={`/matches/${token}`} className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm text-purple-800 hover:border-purple-400">
            Back to matches
          </Link>
        </div>
      </div>

      {items.length === 0 && (
        <Notice kind="info">
          Your plan is empty. Head to your match page and hit &quot;Add to my plan&quot; on anything worth your time.
        </Notice>
      )}

      {SECTIONS.map((sec) => {
        const secItems = items.filter((i) => i.entityType === sec.type);
        if (secItems.length === 0 && sec.type !== "custom") return null;
        return (
          <section key={sec.type} className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold">{sec.title}</h2>
              <p className="text-sm text-stone-500">{sec.blurb}</p>
            </div>
            <div className="space-y-3">
              {secItems.map((item) => (
                <PlanCard key={item.id} item={item} doneLabel={sec.doneLabel} onPatch={patch} onRemove={remove} />
              ))}
            </div>
            {sec.type === "custom" && (
              <form onSubmit={addCustom} className="flex gap-2">
                <TextInput placeholder="Add a to-do, e.g. print 10 resumes" value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} maxLength={200} />
                <button className="shrink-0 rounded-lg bg-purple-700 px-4 py-2 text-sm text-white hover:bg-purple-800">Add</button>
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
              <Link href={detailHref} className="text-purple-900 hover:underline">
                {item.title}
              </Link>
            ) : (
              item.title
            )}
          </p>
          {item.subtitle && <p className="text-xs text-stone-500">{item.subtitle}</p>}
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
