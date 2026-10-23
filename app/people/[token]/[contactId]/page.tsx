"use client";

// One person's page: identity, add-a-note (dictate or type) with AI
// structuring, the interaction timeline, on-demand "Recall" memory refresher,
// follow-ups, and prep-from-a-pasted-bio. Private to the owner.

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

const KIND_LABELS: Record<string, string> = {
  met: "🤝 met",
  coffee: "☕ coffee",
  referral: "🔁 referral",
  intro: "👋 intro",
  message: "💬 message",
  note: "📝 note",
  other: "• other",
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
    const d = await res.json();
    setChatBusy(false);
    setChat([...next, { role: "assistant", content: res.ok ? d.reply : d.error ?? "Something went wrong." }]);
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

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href={`/people/${token}`} className="text-sm text-accent-800 underline">
        ← All my people
      </Link>

      <div className="flex items-start justify-between gap-3">
        <div>
          <h1>{contact.name}</h1>
          <p className="text-sm text-stone-600">{[contact.roleLabel, contact.company, contact.eventName && `met at ${contact.eventName}`].filter(Boolean).join(" · ")}</p>
          {contact.linkedinUrl && (
            <a href={contact.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-accent-800 underline">
              LinkedIn ↗
            </a>
          )}
        </div>
        <button onClick={remove} className="text-xs text-red-600 underline">
          delete
        </button>
      </div>

      {/* Add a note */}
      <section className="rounded-2xl border-2 border-accent-300 bg-accent-50 p-4 space-y-3">
        <h2 className="font-semibold text-base text-accent-900">🎙 Capture what happened</h2>
        <VoiceNote token={token} onTranscript={(t) => setNote((n) => (n ? `${n} ${t}` : t))} />
        <TextArea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={4000} placeholder="What did you talk about? Any commitments or next steps?" />
        <button onClick={saveNote} disabled={savingNote || !note.trim()} className="rounded-lg bg-accent-700 px-4 py-2 text-sm font-medium text-white hover:bg-accent-800 disabled:opacity-50">
          {savingNote ? "Saving & analyzing…" : "Save note"}
        </button>
      </section>

      {/* Follow-ups */}
      {followUps.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
          <h2 className="font-semibold text-sm text-amber-900">✅ Follow-ups ({followUps.filter((f) => f.status !== "done").length} open)</h2>
          {followUps.map((f) => (
            <div key={f.id} className={`rounded-lg border p-3 text-sm ${f.status === "done" ? "border-green-200 bg-green-50" : "border-stone-200 bg-white"}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className={f.status === "done" ? "line-through text-stone-400" : ""}>{f.reason}</p>
                  {f.draftMessage && <p className="text-xs text-stone-500 mt-1 italic">Draft: {f.draftMessage}</p>}
                  <p className="text-xs text-stone-400">{[f.channel, f.dueAt ? new Date(f.dueAt).toLocaleDateString() : null].filter(Boolean).join(" · ")}</p>
                </div>
                <button onClick={() => followUpStatus(f.id, f.status === "done" ? "open" : "done")} className="shrink-0 text-xs text-accent-800 underline">
                  {f.status === "done" ? "undo" : "done"}
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Recall */}
      <section className="rounded-xl border border-accent-200 bg-accent-50/60 p-4 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-sm text-accent-900">🧠 Recall</h2>
          <button onClick={getRecall} disabled={recallBusy || interactions.length === 0} className="text-xs text-accent-800 underline disabled:opacity-40">
            {recallBusy ? "thinking…" : recall ? "refresh" : "generate"}
          </button>
        </div>
        {recall ? (
          <p className="text-sm text-stone-700">{recall}</p>
        ) : (
          <p className="text-xs text-stone-500">Generated from your notes.</p>
        )}
      </section>

      {/* Organized report */}
      <section className="rounded-xl border border-accent-200 bg-white p-4 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-sm text-accent-900">📋 Full report</h2>
          <button
            onClick={getReport}
            disabled={reportBusy}
            className="text-xs text-accent-800 underline disabled:opacity-40"
          >
            {reportBusy ? "assembling…" : report ? "refresh" : "generate"}
          </button>
        </div>
        {report ? (
          <pre className="whitespace-pre-wrap font-sans text-sm text-stone-700">{report}</pre>
        ) : (
          <p className="text-xs text-stone-500">Background, what you discussed, commitments, next step.</p>
        )}
      </section>

      {/* Ask about this person */}
      <section className="rounded-xl border border-accent-200 bg-white p-4 space-y-3">
        <h2 className="font-semibold text-sm text-accent-900">💬 Ask about {contact.name.split(" ")[0]}</h2>
        {chat.length === 0 && (
          <p className="text-xs text-stone-500">Answered from your notes only. &quot;What did they ask me to do?&quot;</p>
        )}
        {chat.length > 0 && (
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {chat.map((m, i) => (
              <div key={i} className={`rounded-lg px-3 py-2 text-sm ${m.role === "user" ? "bg-accent-50 border border-accent-100 ml-8" : "bg-stone-50 border border-stone-100 mr-8"}`}>
                {m.content}
              </div>
            ))}
            {chatBusy && <p className="text-xs text-stone-400 mr-8">thinking…</p>}
          </div>
        )}
        <form onSubmit={sendChat} className="flex gap-2">
          <input
            className={inputClass}
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            maxLength={2000}
            placeholder="Ask a question…"
          />
          <button disabled={chatBusy || !chatInput.trim()} className="shrink-0 rounded-lg bg-accent-700 px-4 text-sm text-white disabled:opacity-50">
            Ask
          </button>
        </form>
      </section>

      {/* Timeline: chronological flow, oldest at top -> newest at bottom,
          dots on a connecting rail so the relationship reads as a story. */}
      <section className="space-y-3">
        <h2 className="font-semibold text-sm text-stone-500 uppercase tracking-wide">🕐 Timeline</h2>
        {interactions.length === 0 ? (
          <p className="text-sm text-stone-500">No notes yet.</p>
        ) : (
          <ol className="relative ml-2 border-l-2 border-accent-200">
            {[...interactions].reverse().map((i, idx, arr) => {
              const isLatest = idx === arr.length - 1;
              const d = new Date(i.createdAt);
              const days = Math.floor((renderedAt - d.getTime()) / 86_400_000);
              const ago = days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
              return (
                <li key={i.id} className={`relative pl-6 ${isLatest ? "pb-1" : "pb-6"}`}>
                  <span
                    aria-hidden
                    className={`absolute -left-[9px] top-1.5 h-4 w-4 rounded-full border-2 ${
                      isLatest ? "border-accent-600 bg-accent-600 ring-4 ring-accent-100" : "border-accent-300 bg-white"
                    }`}
                  />
                  <p className="text-xs text-stone-400">
                    <span className="font-medium text-stone-600">{KIND_LABELS[i.kind] ?? "📝 note"}</span>
                    {" · "}
                    {d.toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {ago}
                    {isLatest && <span className="ml-2 rounded-full bg-accent-100 px-2 py-0.5 text-accent-700">latest</span>}
                  </p>
                  <div className="mt-1 rounded-lg border border-stone-200 bg-white p-3">
                    {/* The heading line. The AI summary when there is one;
                        otherwise the note's own first line, so an entry is
                        never blank when the AI was unavailable. */}
                    <p className="text-sm font-medium">
                      {i.structured?.summary || i.rawText.split("\n")[0].slice(0, 120)}
                    </p>

                    {/* Commitments stay visible: they are the only part of a
                        note that is an obligation rather than a record. */}
                    {i.structured?.commitments && i.structured.commitments.length > 0 && (
                      <p className="mt-1 text-xs text-amber-800">Commitments: {i.structured.commitments.join("; ")}</p>
                    )}

                    <button
                      type="button"
                      onClick={() => setOpenNotes((o) => ({ ...o, [i.id]: !o[i.id] }))}
                      aria-expanded={Boolean(openNotes[i.id])}
                      className="mt-2 text-xs text-accent-800 underline"
                    >
                      {openNotes[i.id] ? "Hide note" : "Read the note"}
                    </button>

                    {openNotes[i.id] && (
                      <div className="mt-2 border-t border-stone-200 pt-2">
                        <p className="whitespace-pre-wrap text-sm text-stone-700">{i.rawText}</p>
                        {i.structured?.topics && i.structured.topics.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {i.structured.topics.map((t) => (
                              <span key={t} className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* Prep from pasted bio */}
      <section className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-2">
        <h2 className="font-semibold text-sm text-stone-700">🎯 Prep to talk to them</h2>
        <p className="text-xs text-stone-500">
          Upload their LinkedIn PDF (on their profile: More → Save to PDF) or paste anything you know. We extract the
          text, discard the PDF, and never fetch LinkedIn directly.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="cursor-pointer rounded-lg border border-accent-300 bg-white px-3 py-1.5 text-sm text-accent-800 hover:border-accent-500">
            {pdfBusy ? "Reading PDF…" : "Upload LinkedIn PDF"}
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              disabled={pdfBusy}
              onChange={(e) => e.target.files?.[0] && uploadPdf(e.target.files[0])}
            />
          </label>
          {pdfMsg && <span className="text-xs text-stone-500">{pdfMsg}</span>}
        </div>
        <textarea className={inputClass} rows={4} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={100000} placeholder="…or paste a bio / notes about their background" />
        <button onClick={getPrep} disabled={prepBusy} className="rounded-lg border border-accent-300 bg-white px-4 py-2 text-sm font-medium text-accent-800 hover:border-accent-500 disabled:opacity-50">
          {prepBusy ? "thinking…" : "Get talking points"}
        </button>
        {aiError && <p className="text-sm text-rose-700">{aiError}</p>}
        {prep && <div className="text-sm text-stone-700 whitespace-pre-wrap rounded-lg bg-accent-50 border border-accent-100 p-3">{prep}</div>}
      </section>
    </div>
  );
}
