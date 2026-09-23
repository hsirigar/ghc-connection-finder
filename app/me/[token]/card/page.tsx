"use client";

// QR intro-card editor. LinkedIn is always on the card (from the profile);
// the "+" flow offers three paths: popular presets (GitHub, email, ...), any
// custom link, or a document upload (e.g. resume PDF). The QR points to the
// public card page (/c/<slug>) for flashing or printing at the event.

import Link from "next/link";
import QRCode from "qrcode";
import { use, useEffect, useState } from "react";
import { Field, Notice, SubmitButton, TextInput } from "@/components/forms";
import { CardItemIcon } from "@/components/CardIcons";
import { CARD_PRESETS, itemVisibility, VISIBILITY_LABELS, type CardItem, type CardVisibility } from "@/lib/cardPresets";
import { ShareExtras } from "@/components/ShareExtras";
import { downscaleImage } from "@/lib/downscale";
import { TokenSaver } from "@/components/planner";
import { saveImage } from "@/lib/saveImage";

type AddMode = null | "choose" | "preset" | "other" | "document";

export default function CardEditorPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [state, setState] = useState<"loading" | "notfound" | "ok">("loading");
  const [slug, setSlug] = useState("");
  const [docsSlug, setDocsSlug] = useState("");
  const [docsViews, setDocsViews] = useState(0);
  const [docsLastViewed, setDocsLastViewed] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [photoFileId, setPhotoFileId] = useState<string | null>(null);
  const [photoInDirectory, setPhotoInDirectory] = useState(false);
  const [items, setItems] = useState<CardItem[]>([]);
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [addMode, setAddMode] = useState<AddMode>(null);
  const [presetKind, setPresetKind] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newFile, setNewFile] = useState<File | null>(null);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/card?token=${encodeURIComponent(token)}`);
      if (!res.ok) {
        setState("notfound");
        return;
      }
      const d = await res.json();
      setSlug(d.slug);
      setDocsSlug(d.docsSlug ?? "");
      setDocsViews(d.docsViews ?? 0);
      setDocsLastViewed(d.docsLastViewed ?? null);
      setName(d.name);
      setLinkedinUrl(d.linkedinUrl);
      setPhotoFileId(d.photoFileId);
      setPhotoInDirectory(Boolean(d.photoInDirectory));
      setItems(d.items);
      setState("ok");
    })();
  }, [token]);

  useEffect(() => {
    if (!slug) return;
    QRCode.toDataURL(`${window.location.origin}/c/${slug}`, { width: 480, margin: 2, color: { dark: "#263a38" } }).then(setQr);
  }, [slug]);

  async function save(next: CardItem[]) {
    setBusy(true);
    setMsg(null);
    const res = await fetch(`/api/card?token=${encodeURIComponent(token)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: next }),
    });
    const d = await res.json();
    setBusy(false);
    if (res.ok) {
      setItems(d.items);
      setMsg({ ok: true, text: "Card saved." });
      resetAdd();
    } else {
      setMsg({ ok: false, text: d.error });
    }
  }

  async function setVisibility(id: string, visibility: CardVisibility) {
    await save(items.map((it) => (it.id === id ? { ...it, visibility } : it)));
  }

  function resetAdd() {
    setAddMode(null);
    setPresetKind(null);
    setNewTitle("");
    setNewUrl("");
    setNewFile(null);
  }

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    const id = `i${Date.now()}`;
    if (addMode === "document") {
      if (!newFile || !newTitle.trim()) return;
      setBusy(true);
      const fd = new FormData();
      fd.set("purpose", "document");
      fd.set("file", newFile);
      const res = await fetch(`/api/card/upload?token=${encodeURIComponent(token)}`, { method: "POST", body: fd });
      const d = await res.json();
      if (!res.ok) {
        setBusy(false);
        setMsg({ ok: false, text: d.error });
        return;
      }
      // Documents land locked by default: a resume should never be on a
      // public URL because someone forgot to change a setting.
      await save([...items, { id, kind: "document", title: newTitle.trim(), fileId: d.fileId, visibility: "docs" }]);
    } else if (addMode === "preset" && presetKind) {
      const preset = CARD_PRESETS.find((p) => p.kind === presetKind)!;
      await save([...items, { id, kind: preset.kind, title: preset.label, url: newUrl }]);
    } else if (addMode === "other") {
      if (!newTitle.trim()) return;
      await save([...items, { id, kind: "other", title: newTitle.trim(), url: newUrl }]);
    }
  }

  async function uploadPhoto(file: File) {
    setBusy(true);
    setMsg(null);
    // Shrink before sending: a phone photo is several megabytes and is drawn
    // here at 96px and in the directory at 40px.
    const small = await downscaleImage(file);
    const fd = new FormData();
    fd.set("purpose", "photo");
    fd.set("file", small);
    const res = await fetch(`/api/card/upload?token=${encodeURIComponent(token)}`, { method: "POST", body: fd });
    const d = await res.json();
    setBusy(false);
    if (res.ok) setPhotoFileId(d.fileId);
    else setMsg({ ok: false, text: d.error });
  }

  async function savePhotoVisibility(next: boolean) {
    setPhotoInDirectory(next);
    const res = await fetch(`/api/card/photo-visibility?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photoInDirectory: next }),
    });
    if (!res.ok) {
      // Put the switch back rather than leaving the UI claiming something
      // that is not true on the server.
      setPhotoInDirectory(!next);
      setMsg({ ok: false, text: "Couldn't save that setting. Please try again." });
    }
  }

  if (state === "loading") return <p className="text-sm text-stone-500 text-center py-12">Loading your card…</p>;
  if (state === "notfound")
    return (
      <div className="mx-auto max-w-md text-center py-12 space-y-2">
        <h1>Page not found</h1>
        <p className="text-sm text-stone-600">This link is invalid or the profile was deleted.</p>
      </div>
    );

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <TokenSaver token={token} />
      <div>
        <Link href={`/matches/${token}`} className="text-sm text-accent-800 underline">
          ← Back to my matches
        </Link>
        <h1 className="mt-2">My QR intro card</h1>
        <p className="text-sm text-stone-600 mt-1">
          Show this code to anyone you meet at GHC; scanning opens your card with exactly the links you choose to
          share. Save it to your phone or print it on a badge insert.
        </p>
        <p className="text-sm text-stone-600 mt-2 rounded-lg bg-accent-50 border border-accent-100 px-3 py-2">
          Want personalized speaker, session, company, and people matches too?{" "}
          <Link href={`/me/${token}`} className="text-accent-800 underline font-medium">
            Add your interests
          </Link>{" "}
          , it takes about two minutes.
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <div className="rounded-xl border border-stone-200 bg-white p-5 text-center space-y-3">
          {qr && (
            // eslint-disable-next-line @next/next/no-img-element -- locally generated data URL
            <img src={qr} alt="Your QR code" className="mx-auto w-56 h-56" />
          )}
          <div className="flex justify-center gap-3 text-sm">
            {qr && (
              <button
                type="button"
                onClick={() => saveImage(qr, "notecard-qr.png", "My Notecard QR")}
                className="rounded-lg bg-accent-800 px-4 py-2 text-white hover:bg-accent-700"
              >
                Save QR
              </button>
            )}
            <a href={`/c/${slug}`} target="_blank" className="rounded-lg border border-stone-300 px-4 py-2 text-accent-800 hover:border-accent-400">
              Preview card
            </a>
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-5 space-y-3">
          <p className="text-sm font-medium">Your photo</p>
          {photoFileId ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/files/${photoFileId}`} alt={name} className="h-24 w-24 rounded-full object-cover border-2 border-accent-200" />
          ) : (
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-accent-100 text-3xl font-bold text-accent-700">
              {name.charAt(0)}
            </div>
          )}
          <label className="block text-sm">
            <span className="text-stone-600 text-xs">JPEG/PNG/WebP, up to 3 MB</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="block mt-1 text-xs"
              onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0])}
            />
          </label>

          {/* One photo, two places. It always appears on your own QR card,
              which you hand to one person at a time. Appearing beside your
              name in the directory and in other people's matches reaches a
              far wider audience, so that stays a separate, explicit choice. */}
          <label className="flex items-start gap-2 border-t border-stone-200 pt-3 text-sm">
            <input
              type="checkbox"
              checked={photoInDirectory}
              disabled={!photoFileId}
              onChange={(e) => savePhotoVisibility(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Also show it in the attendee directory and next to my name in matches
              <span className="block text-xs text-stone-500">
                {photoFileId
                  ? "Your photo is never used for matching, only shown."
                  : "Upload a photo first."}
              </span>
            </span>
          </label>
        </div>
      </div>

      <section className="space-y-3">
        <h2>What&apos;s on your card</h2>
        <div className="space-y-2">
          <div className="flex items-center gap-3 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3">
            <CardItemIcon kind="linkedin" title="LinkedIn" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">LinkedIn</p>
              <p className="text-xs text-stone-500 truncate">{linkedinUrl}</p>
            </div>
            <span className="text-xs text-stone-400">always on (from your profile)</span>
          </div>
          {items.map((it) => {
            const vis = itemVisibility(it);
            return (
              <div key={it.id} className="rounded-lg border border-stone-200 bg-white px-4 py-3">
                <div className="flex items-center gap-3">
                  <CardItemIcon kind={it.kind} title={it.title} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{it.title}</p>
                    <p className="text-xs text-stone-500 truncate">{it.kind === "document" ? "uploaded document" : it.url}</p>
                  </div>
                  <button
                    disabled={busy}
                    onClick={() => save(items.filter((x) => x.id !== it.id))}
                    className="text-xs text-red-600 underline disabled:opacity-50"
                  >
                    remove
                  </button>
                </div>
                <div className="mt-2 flex items-center gap-2 border-t border-stone-100 pt-2">
                  <span className="text-xs text-stone-500">Who sees it</span>
                  <select
                    value={vis}
                    disabled={busy}
                    aria-label={`Who sees ${it.title}`}
                    onChange={(e) => setVisibility(it.id, e.target.value as CardVisibility)}
                    className={`rounded-lg border px-2 py-1 text-xs ${
                      vis === "public" ? "border-stone-300 text-stone-700" : "border-accent-300 bg-accent-50 text-accent-900"
                    }`}
                  >
                    {(["public", "docs", "private"] as CardVisibility[]).map((v) => (
                      <option key={v} value={v}>
                        {VISIBILITY_LABELS[v]}
                      </option>
                    ))}
                  </select>
                  {vis === "docs" && <span className="text-xs text-accent-800">on your documents QR only</span>}
                </div>
              </div>
            );
          })}
        </div>

        {addMode === null && (
          <button
            onClick={() => setAddMode("choose")}
            className="w-full rounded-lg border-2 border-dashed border-stone-300 py-3 text-sm text-accent-800 hover:border-accent-400"
          >
            + Add to my card
          </button>
        )}

        <ShareExtras
          token={token}
          slug={slug}
          docsSlug={docsSlug}
          docTitles={items.filter((it) => itemVisibility(it) === "docs").map((it) => it.title)}
          docsViews={docsViews}
          docsLastViewed={docsLastViewed}
          onRotated={setDocsSlug}
        />

        {addMode === "choose" && (
          <div className="rounded-xl border border-accent-200 bg-accent-50/50 p-4 space-y-2">
            <p className="text-sm font-medium">What do you want to add?</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <button onClick={() => setAddMode("preset")} className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm hover:border-accent-400">
                Popular links
                <span className="block text-xs text-stone-500">GitHub, email, website…</span>
              </button>
              <button onClick={() => setAddMode("other")} className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm hover:border-accent-400">
                Other link
                <span className="block text-xs text-stone-500">any title + any URL</span>
              </button>
              <button onClick={() => setAddMode("document")} className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm hover:border-accent-400">
                Document
                <span className="block text-xs text-stone-500">resume or any PDF</span>
              </button>
            </div>
            <button onClick={resetAdd} className="text-xs text-stone-500 underline">
              cancel
            </button>
          </div>
        )}

        {addMode === "preset" && (
          <form onSubmit={addItem} className="rounded-xl border border-accent-200 bg-accent-50/50 p-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {CARD_PRESETS.map((p) => (
                <button
                  type="button"
                  key={p.kind}
                  onClick={() => setPresetKind(p.kind)}
                  className={`rounded-full border px-3 py-1 text-sm ${presetKind === p.kind ? "border-accent-600 bg-accent-600 text-white" : "border-stone-300 bg-white hover:border-accent-400"}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {presetKind && (
              <Field label={CARD_PRESETS.find((p) => p.kind === presetKind)!.label} required>
                <TextInput
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder={CARD_PRESETS.find((p) => p.kind === presetKind)!.placeholder}
                  required
                />
              </Field>
            )}
            <div className="flex gap-3 items-center">
              <SubmitButton busy={busy}>Add</SubmitButton>
              <button type="button" onClick={resetAdd} className="text-xs text-stone-500 underline">
                cancel
              </button>
            </div>
          </form>
        )}

        {addMode === "other" && (
          <form onSubmit={addItem} className="rounded-xl border border-accent-200 bg-accent-50/50 p-4 space-y-3">
            <Field label="Title" required hint="What is it? e.g. Devpost, Blog, Calendly">
              <TextInput value={newTitle} onChange={(e) => setNewTitle(e.target.value)} maxLength={40} required />
            </Field>
            <Field label="Link" required>
              <TextInput value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="https://…" required />
            </Field>
            <div className="flex gap-3 items-center">
              <SubmitButton busy={busy}>Add</SubmitButton>
              <button type="button" onClick={resetAdd} className="text-xs text-stone-500 underline">
                cancel
              </button>
            </div>
          </form>
        )}

        {addMode === "document" && (
          <form onSubmit={addItem} className="rounded-xl border border-accent-200 bg-accent-50/50 p-4 space-y-3">
            <Field label="Title" required hint="e.g. Resume, Portfolio PDF">
              <TextInput value={newTitle} onChange={(e) => setNewTitle(e.target.value)} maxLength={40} required />
            </Field>
            <Field label="PDF file" required hint="Up to 3 MB.">
              <input
                type="file"
                accept="application/pdf"
                required
                className="block text-sm"
                onChange={(e) => setNewFile(e.target.files?.[0] ?? null)}
              />
            </Field>
            <div className="flex gap-3 items-center">
              <SubmitButton busy={busy}>Upload &amp; add</SubmitButton>
              <button type="button" onClick={resetAdd} className="text-xs text-stone-500 underline">
                cancel
              </button>
            </div>
          </form>
        )}

        {msg && <Notice kind={msg.ok ? "success" : "error"}>{msg.text}</Notice>}
      </section>
    </div>
  );
}
