"use client";

// One person's page: identity, add-a-note (dictate or type) with AI
// structuring, the interaction timeline, on-demand "Recall" memory refresher,
// follow-ups, and prep-from-a-pasted-bio. Private to the owner.
//
// Layout (devlog Phase 46): a quiet header, then three tabs. Everything used to
// be stacked as seven differently coloured boxes, so opening a person meant
// scrolling past AI panels to find the one thing you came for (usually: add a
// note, or see what you owe them). Notes is the default tab because that is
// the action you take straight after a conversation.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import { TextArea, inputClass } from "@/components/forms";
import { VoiceNote } from "@/components/VoiceNote";

type Structured = {
  summary: string;
  topics: string[];
  commitments: string[];
  suggestedFollowUp: { when: string; channel: string; draftMessage: string } | null;
} | null;
type Interaction = { id: string; kind: string; rawText: string; structured: Structured; createdAt: string };
type FollowUp = { id: string; reason: string; channel: string; draftMessage: string; dueAt: string | null; status: string };
type Contact = { id: string; name: string; company: string | null; roleLabel: string | null; linkedinUrl: string | null; eventName: string; bio: string | null; recallSummary: string | null; report: string | null };
type ChatMsg = { role: "user" | "assistant"; content: string };
type Tab = "notes" | "insights" | "prep";

const KIND_LABELS: Record<string, string> = {
  met: "Met",
  coffee: "Coffee",
  referral: "Referral",
  intro: "Intro",
  message: "Message",
  note: "Note",
  other: "Other",
};

// A failing route does not always answer in JSON, and parsing an empty body
// throws. Read defensively so a server fault surfaces as a message rather
// than as silence.
async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const text = await res.text();
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

const linkButton = "text-xs font-medium text-accent-800 hover:underline disabled:opacity-40";

export default function ContactDetail({ params }: { params: Promise<{ token: string; contactId: string }> }) {
  const { token, contactId } = use(params);
  const router = useRouter();
  // Clock read once per mount: reading it during render is impure (the same
  // render could produce different output), and "3 days ago" does not need to
  // tick while the page is open.
  const [renderedAt] = useState(() => Date.now());
  const [contact, setContact] = useState<Contact | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "notfound">("loading");
  const [tab, setTab] = useState<Tab>("notes");
  const [showDone, setShowDone] = useState(false);

  const [note, setNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [recall, setRecall] = useState<string | null>(null);
  const [recallBusy, setRecallBusy] = useState(false);
  const [bio, setBio] = useState("");
  const [prep, setPrep] = useState<string | null>(null);
  const [prepBusy, setPrepBusy] = useState(false);
  // The AI actions used to swallow every failure: the button stopped spinning
  // and nothing appeared, which is indistinguishable from a broken app. When
  // Groq retired the model underneath us, this is why it looked like nothing
  // happened at all.
  const [aiError, setAiError] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfMsg, setPdfMsg] = useState<string | null>(null);
  const [report, setReport] = useState<string | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [reload, setReload] = useState(0);
  // Which timeline entries have their full note open. The timeline is meant
  // to be skimmed: what happened and when. Printing every transcript inline
  // turned a relationship into a wall of text and buried the one line that
  // actually says what the conversation was.
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/people/${contactId}?token=${encodeURIComponent(token)}`);
      if (!res.ok) {
        setState("notfound");
        return;
      }
      const d = await res.json();
      setContact(d.contact);
      setInteractions(d.interactions);
      setFollowUps(d.followUps);
      setRecall(d.contact.recallSummary);
      setReport(d.contact.report);
      setBio(d.contact.bio ?? "");
      setState("ok");
    })();
  }, [token, contactId, reload]);

  async function saveNote() {
    if (!note.trim()) return;
    setSavingNote(true);
    const res = await fetch(`/api/people/${contactId}/note?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rawText: note }),
    });
    setSavingNote(false);
    if (res.ok) {
      setNote("");
      setRecall(null);
      setReport(null);
      setReload((r) => r + 1);
    }
  }

  async function getReport() {
    setReportBusy(true);
    setAiError(null);
    const res = await fetch(`/api/people/${contactId}/report?token=${encodeURIComponent(token)}`, { method: "POST" });
    const d = await readJson(res);
    setReportBusy(false);
    if (res.ok) setReport(d.report as string);
    else setAiError((d.error as string) ?? `Couldn't assemble the report (error ${res.status}).`);
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || chatBusy) return;
    const next: ChatMsg[] = [...chat, { role: "user", content: q }];
    setChat(next);
    setChatInput("");
    setChatBusy(true);
    const res = await fetch(`/api/people/${contactId}/chat?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: next }),
    });
    const d = await readJson(res);
    setChatBusy(false);
    setChat([...next, { role: "assistant", content: res.ok ? (d.reply as string) : ((d.error as string) ?? "Something went wrong.") }]);
  }

  async function getRecall() {
    setRecallBusy(true);
    setAiError(null);
    try {
      const res = await fetch(`/api/people/${contactId}/recall?token=${encodeURIComponent(token)}`, { method: "POST" });
      const d = await readJson(res);
      if (res.ok) setRecall(d.summary as string);
      else setAiError((d.error as string) ?? `Couldn't build a recall summary (error ${res.status}).`);
    } catch {
      setAiError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setRecallBusy(false);
    }
  }

  async function uploadPdf(file: File) {
    setPdfBusy(true);
    setPdfMsg(null);
    const fd = new FormData();
    fd.set("file", file);
    const res = await fetch(`/api/people/${contactId}/linkedin-pdf?token=${encodeURIComponent(token)}`, { method: "POST", body: fd });
    const d = await res.json();
    setPdfBusy(false);
    if (res.ok) {
      setBio(d.text);
      setReport(null);
      setPdfMsg("Imported from PDF. Review below, then get talking points.");
    } else {
      setPdfMsg(d.error);
    }
  }

  async function getPrep() {
    setPrepBusy(true);
    setAiError(null);
    try {
      const res = await fetch(`/api/people/${contactId}/prep?token=${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bio }),
      });
      const d = await readJson(res);
      if (res.ok) setPrep(d.points as string);
      else setAiError((d.error as string) ?? `Couldn't generate talking points (error ${res.status}).`);
    } catch {
      setAiError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setPrepBusy(false);
    }
  }

  async function followUpStatus(id: string, status: "done" | "open") {
    await fetch(`/api/people/followups?token=${encodeURIComponent(token)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    setFollowUps((xs) => xs.map((f) => (f.id === id ? { ...f, status } : f)));
  }

  async function remove() {
    if (!confirm("Delete this person and all your notes about them?")) return;
    await fetch(`/api/people/${contactId}?token=${encodeURIComponent(token)}`, { method: "DELETE" });
    router.push(`/people/${token}`);
  }

  if (state === "loading") return <p className="text-sm text-stone-500 text-center py-12">Loading…</p>;
  if (state === "notfound" || !contact)
    return (
      <div className="mx-auto max-w-md text-center py-12 space-y-2">
        <h1>Not found</h1>
        <p className="text-sm text-stone-600">This person isn&apos;t in your list or the link is invalid.</p>
      </div>
    );

  const firstName = contact.name.split(" ")[0];
  const openFollowUps = followUps.filter((f) => f.status !== "done");
  const doneFollowUps = followUps.filter((f) => f.status === "done");
  const subtitle = [contact.roleLabel, contact.company].filter(Boolean).join(" at ");
  const TABS: { id: Tab; label: string }[] = [
    { id: "notes", label: interactions.length ? `Notes (${interactions.length})` : "Notes" },
    { id: "insights", label: "Ask AI" },
    { id: "prep", label: "Prep" },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href={`/people/${token}`} className="text-sm text-stone-500 hover:text-accent-800">
        ← My people
      </Link>

      {/* Header */}
      <header className="flex items-center gap-4">
        <div aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent-100 text-lg font-semibold text-accent-800">
          {initials(contact.name)}
        </div>
        <div className="min-w-0">
          <h1 className="truncate">{contact.name}</h1>
          <p className="text-sm text-stone-600">
            {[subtitle, contact.eventName && `Met at ${contact.eventName}`].filter(Boolean).join(" · ")}
            {contact.linkedinUrl && (
              <>
                {(subtitle || contact.eventName) && " · "}
                <a href={contact.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-accent-800 hover:underline">
                  LinkedIn ↗
                </a>
              </>
            )}
          </p>
        </div>
      </header>

      {/* Tabs */}
      <nav role="tablist" className="flex gap-1 border-b border-stone-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition ${
              tab === t.id ? "border-accent-700 text-accent-900" : "border-transparent text-stone-500 hover:text-stone-800"
            }`}
          >
            {t.label}
            {t.id === "notes" && openFollowUps.length > 0 && (
              <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">{openFollowUps.length} to do</span>
            )}
          </button>
        ))}
      </nav>

      {aiError && <p className="text-sm text-rose-700">{aiError}</p>}

      {tab === "notes" && (
        <div className="space-y-6">
          {/* Follow-ups: open ones only; finished ones fold away. */}
          {followUps.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-stone-800">To do</h3>
              {openFollowUps.length === 0 && <p className="text-sm text-stone-500">All caught up with {firstName}.</p>}
              {openFollowUps.map((f) => (
                <div key={f.id} className="flex items-start gap-3 rounded-lg border border-stone-200 border-l-4 border-l-amber-400 bg-white p-3 text-sm">
                  <button
                    onClick={() => followUpStatus(f.id, "done")}
                    aria-label="Mark done"
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border border-stone-400 hover:border-accent-600 hover:bg-accent-50"
                  />
                  <div className="min-w-0">
                    <p>{f.reason}</p>
                    {f.draftMessage && <p className="mt-1 text-xs text-stone-500">Draft: {f.draftMessage}</p>}
                    {(f.channel || f.dueAt) && (
                      <p className="mt-0.5 text-xs text-stone-400">{[f.channel, f.dueAt ? new Date(f.dueAt).toLocaleDateString() : null].filter(Boolean).join(" · ")}</p>
                    )}
                  </div>
                </div>
              ))}
              {doneFollowUps.length > 0 && (
                <button onClick={() => setShowDone((v) => !v)} className={linkButton}>
                  {showDone ? "Hide done" : `Show ${doneFollowUps.length} done`}
                </button>
              )}
              {showDone &&
                doneFollowUps.map((f) => (
                  <div key={f.id} className="flex items-start justify-between gap-3 px-3 text-sm">
                    <p className="text-stone-400 line-through">{f.reason}</p>
                    <button onClick={() => followUpStatus(f.id, "open")} className={linkButton}>
                      undo
                    </button>
                  </div>
                ))}
            </section>
          )}

          {/* Add a note */}
          <section className="space-y-2 rounded-xl border border-stone-200 bg-white p-4">
            <h3 className="text-stone-800">Add a note</h3>
            <TextArea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={4000} placeholder="What did you talk about? Any commitments or next steps?" />
            <div className="flex flex-wrap items-start justify-between gap-3">
              <VoiceNote token={token} onTranscript={(t) => setNote((n) => (n ? `${n} ${t}` : t))} />
              <button
                onClick={saveNote}
                disabled={savingNote || !note.trim()}
                className="rounded-lg bg-accent-700 px-4 py-2 text-sm font-medium text-white hover:bg-accent-800 disabled:opacity-50"
              >
                {savingNote ? "Saving…" : "Save note"}
              </button>
            </div>
          </section>

          {/* Timeline: newest first. On a phone the latest conversation is the
              one you came for, so it should not sit at the bottom. */}
          <section className="space-y-3">
            <h3 className="text-stone-800">History</h3>
            {interactions.length === 0 ? (
              <p className="text-sm text-stone-500">No notes yet. Your first one goes above.</p>
            ) : (
              <ol className="relative ml-1.5 space-y-5 border-l border-stone-200">
                {interactions.map((i) => {
                  const d = new Date(i.createdAt);
                  const days = Math.floor((renderedAt - d.getTime()) / 86_400_000);
                  const ago = days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
                  return (
                    <li key={i.id} className="relative pl-5">
                      <span aria-hidden className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-accent-400" />
                      <p className="text-xs text-stone-400">
                        {KIND_LABELS[i.kind] ?? "Note"} · {d.toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {ago}
                      </p>
                      {/* The heading line. The AI summary when there is one;
                          otherwise the note's own first line, so an entry is
                          never blank when the AI was unavailable. */}
                      <p className="mt-0.5 text-sm text-stone-800">{i.structured?.summary || i.rawText.split("\n")[0].slice(0, 120)}</p>
                      {/* Commitments stay visible: they are the only part of a
                          note that is an obligation rather than a record. */}
                      {i.structured?.commitments && i.structured.commitments.length > 0 && (
                        <p className="mt-1 text-xs text-amber-800">Promised: {i.structured.commitments.join("; ")}</p>
                      )}
                      <button
                        type="button"
                        onClick={() => setOpenNotes((o) => ({ ...o, [i.id]: !o[i.id] }))}
                        aria-expanded={Boolean(openNotes[i.id])}
                        className={`mt-1 ${linkButton}`}
                      >
                        {openNotes[i.id] ? "Hide full note" : "Full note"}
                      </button>
                      {openNotes[i.id] && (
                        <div className="mt-2 rounded-lg bg-stone-50 p-3">
                          <p className="whitespace-pre-wrap text-sm text-stone-700">{i.rawText}</p>
                          {i.structured?.topics && i.structured.topics.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {i.structured.topics.map((t) => (
                                <span key={t} className="rounded-full bg-white px-2 py-0.5 text-xs text-stone-600 ring-1 ring-stone-200">
                                  {t}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      )}

      {tab === "insights" && (
        <div className="space-y-6">
          {/* Ask about this person */}
          <section className="space-y-3">
            <h3 className="text-stone-800">Ask about {firstName}</h3>
            {chat.length === 0 && <p className="text-xs text-stone-500">Answered from your notes only. Try &quot;What did they ask me to do?&quot;</p>}
            {chat.length > 0 && (
              <div className="max-h-80 space-y-2 overflow-y-auto">
                {chat.map((m, i) => (
                  <div key={i} className={`rounded-lg px-3 py-2 text-sm ${m.role === "user" ? "ml-8 bg-accent-50" : "mr-8 bg-stone-100"}`}>
                    {m.content}
                  </div>
                ))}
                {chatBusy && <p className="mr-8 text-xs text-stone-400">thinking…</p>}
              </div>
            )}
            <form onSubmit={sendChat} className="flex gap-2">
              <input className={inputClass} value={chatInput} onChange={(e) => setChatInput(e.target.value)} maxLength={2000} placeholder="Ask a question…" />
              <button disabled={chatBusy || !chatInput.trim()} className="shrink-0 rounded-lg bg-accent-700 px-4 text-sm text-white disabled:opacity-50">
                Ask
              </button>
            </form>
          </section>

          <section className="space-y-1 border-t border-stone-200 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-stone-800">Quick recall</h3>
              <button onClick={getRecall} disabled={recallBusy || interactions.length === 0} className={linkButton}>
                {recallBusy ? "thinking…" : recall ? "Refresh" : "Generate"}
              </button>
            </div>
            <p className={recall ? "text-sm text-stone-700" : "text-xs text-stone-500"}>
              {recall ?? (interactions.length === 0 ? "Add a note first; recall is built from your notes." : "A few lines to jog your memory before you reach out.")}
            </p>
          </section>

          <section className="space-y-1 border-t border-stone-200 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-stone-800">Full report</h3>
              <button onClick={getReport} disabled={reportBusy} className={linkButton}>
                {reportBusy ? "assembling…" : report ? "Refresh" : "Generate"}
              </button>
            </div>
            {report ? (
              <pre className="whitespace-pre-wrap font-sans text-sm text-stone-700">{report}</pre>
            ) : (
              <p className="text-xs text-stone-500">Background, what you discussed, commitments, next step.</p>
            )}
          </section>
        </div>
      )}

      {tab === "prep" && (
        <section className="space-y-3">
          <p className="text-sm text-stone-600">
            Seeing {firstName} again? Upload their LinkedIn PDF (on their profile: More → Save to PDF) or paste what you know, and get
            talking points. We extract the text, discard the PDF, and never fetch LinkedIn directly.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="cursor-pointer rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-accent-800 hover:border-accent-500">
              {pdfBusy ? "Reading PDF…" : "Upload LinkedIn PDF"}
              <input type="file" accept="application/pdf" className="hidden" disabled={pdfBusy} onChange={(e) => e.target.files?.[0] && uploadPdf(e.target.files[0])} />
            </label>
            {pdfMsg && <span className="text-xs text-stone-500">{pdfMsg}</span>}
          </div>
          <textarea className={inputClass} rows={5} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={100000} placeholder="…or paste a bio / notes about their background" />
          <button onClick={getPrep} disabled={prepBusy} className="rounded-lg bg-accent-700 px-4 py-2 text-sm font-medium text-white hover:bg-accent-800 disabled:opacity-50">
            {prepBusy ? "thinking…" : "Get talking points"}
          </button>
          {prep && <div className="whitespace-pre-wrap rounded-lg bg-accent-50 p-3 text-sm text-stone-700">{prep}</div>}
        </section>
      )}

      {/* Destructive action lives at the bottom, away from the name, so it is
          never the first thing a thumb lands on. */}
      <div className="border-t border-stone-200 pt-4">
        <button onClick={remove} className="text-xs text-stone-400 hover:text-red-600 hover:underline">
          Delete {firstName} and all notes
        </button>
      </div>
    </div>
  );
}
