"use client";

// A speaker's own page.
//
// Until now a speaker verified their email and then had nowhere to go: their
// access token existed but was never surfaced, so there was no way to change
// anything about their own listing. This is the minimum that fixes it, which
// is also where a headshot belongs. Uploading is authenticated with the token
// in the URL, and anything uploaded waits for the same moderator approval the
// rest of a claim already goes through.

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { downscaleImage } from "@/lib/downscale";

type Me = {
  name: string;
  title: string | null;
  company: string | null;
  approved: boolean;
  photoUrl: string | null;
  pendingPhotoUrl: string | null;
};

export default function SpeakerPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [me, setMe] = useState<Me | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "notfound">("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/speakers/me?token=${encodeURIComponent(token)}`);
      if (!res.ok) {
        setState("notfound");
        return;
      }
      setMe(await res.json());
      setState("ok");
    })();
  }, [token]);

  async function upload(file: File) {
    setBusy(true);
    setMsg(null);
    try {
      const small = await downscaleImage(file);
      const fd = new FormData();
      fd.set("file", small);
      const res = await fetch(`/api/speakers/photo?token=${encodeURIComponent(token)}`, { method: "POST", body: fd });
      const text = await res.text();
      const d = text ? (JSON.parse(text) as { message?: string; error?: string; fileId?: string }) : {};
      if (res.ok) {
        setMsg({ ok: true, text: d.message ?? "Uploaded." });
        setMe((m) => (m ? { ...m, pendingPhotoUrl: d.fileId ? `/api/files/${d.fileId}?token=${encodeURIComponent(token)}` : m.pendingPhotoUrl } : m));
      } else setMsg({ ok: false, text: d.error ?? `Upload failed (error ${res.status}).` });
    } catch {
      setMsg({ ok: false, text: "Couldn't reach the server. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  if (state === "loading") return <p className="py-12 text-center text-sm text-stone-500">Loading…</p>;
  if (state === "notfound" || !me)
    return (
      <div className="mx-auto max-w-md space-y-4">
        <h1>Page not found</h1>
        <p className="text-sm text-stone-600">This link is not valid. Check the link in your verification email.</p>
      </div>
    );

  const shown = me.pendingPhotoUrl ?? me.photoUrl;

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1>{me.name}</h1>
        <p className="mt-1 text-sm text-stone-600">{[me.title, me.company].filter(Boolean).join(" · ")}</p>
      </div>

      <p
        className={`rounded-lg border px-3 py-2 text-sm ${
          me.approved ? "border-accent-200 bg-accent-50 text-accent-900" : "border-amber-200 bg-amber-50 text-amber-900"
        }`}
      >
        {me.approved
          ? "Your listing is live in the speaker directory."
          : "A moderator is reviewing your listing. It goes live once approved."}
      </p>

      <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-5">
        <h2>Your photo</h2>
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt={me.name} className="h-24 w-24 rounded-full border-2 border-accent-200 object-cover" />
        ) : (
          <div className="flex h-24 w-24 items-center justify-center rounded-full bg-accent-100 text-3xl font-bold text-accent-700">
            {me.name.charAt(0)}
          </div>
        )}
        {me.pendingPhotoUrl && (
          <p className="text-xs text-amber-800">Waiting for moderator approval before it appears on your listing.</p>
        )}
        <label className="block text-sm">
          <span className="text-xs text-stone-600">JPEG/PNG/WebP, up to 3 MB. Your own photo only.</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            className="mt-1 block text-xs"
            onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
          />
        </label>
        {msg && <p className={`text-sm ${msg.ok ? "text-accent-800" : "text-rose-700"}`}>{msg.text}</p>}
      </section>

      <p className="text-sm text-stone-600">
        <Link href="/directory/speakers" className="text-accent-800 underline">
          Browse the speaker directory
        </Link>
      </p>
    </div>
  );
}
