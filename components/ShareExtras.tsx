"use client";

// The two-QR chooser on the card editor.
//
// Every attendee has two permanent cards and picks which one to hold up:
//   Open card       - public items only. The default, and the one to show a
//                     peer, a booth queue, or anyone photographing the screen
//                     from behind you.
//   Documents card  - the same card plus the items marked "Only my documents
//                     QR", typically a resume. The one to show a recruiter.
//
// This replaced per-conversation unlock codes in September 2026. Codes were
// built to keep a resume off a public URL, but they expired in 15 minutes and
// allowed three reads, which broke the case they existed for: a recruiter who
// scans at a booth and opens it on the train three days later. Neither card
// expires now. The protection is the rotate button below.

import QRCode from "qrcode";
import { saveImage } from "@/lib/saveImage";
import { useEffect, useState } from "react";

type Props = {
  token: string;
  slug: string;
  docsSlug: string;
  docTitles: string[];
  docsViews: number;
  docsLastViewed: string | null;
  onRotated: (slug: string) => void;
};

export function ShareExtras({ token, slug, docsSlug, docTitles, docsViews, docsLastViewed, onRotated }: Props) {
  const [which, setWhich] = useState<"open" | "docs">("open");
  const [qr, setQr] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeSlug = which === "docs" ? docsSlug : slug;
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/c/${activeSlug}`;

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    QRCode.toDataURL(url, { width: 320, margin: 1, color: { dark: "#2c4643", light: "#ffffff" } })
      .then((d) => !cancelled && setQr(d))
      .catch(() => !cancelled && setQr(null));
    return () => {
      cancelled = true;
    };
  }, [url]);

  async function rotate() {
    setRotating(true);
    setError(null);
    try {
      const res = await fetch(`/api/card/rotate-docs?token=${encodeURIComponent(token)}`, { method: "POST" });
      const text = await res.text();
      const d = text ? (JSON.parse(text) as { docsCardSlug?: string; error?: string }) : {};
      if (res.ok && d.docsCardSlug) {
        onRotated(d.docsCardSlug);
        setConfirmRotate(false);
      } else setError(d.error ?? `Couldn't replace the link (error ${res.status}).`);
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setRotating(false);
    }
  }

  const tab = (key: "open" | "docs", label: string) => (
    <button
      key={key}
      type="button"
      onClick={() => setWhich(key)}
      className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${
        which === key ? "bg-accent-800 text-white" : "bg-white text-stone-700 border border-stone-300"
      }`}
    >
      {label}
    </button>
  );

  return (
    <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
      <div>
        <h2 className="font-semibold">Your two QR codes</h2>
        <p className="mt-1 text-sm text-stone-600">
          Show whichever suits the conversation. Both keep working; neither expires.
        </p>
      </div>

      <div className="flex gap-2">
        {tab("open", "Open card")}
        {tab("docs", "With documents")}
      </div>

      {which === "docs" && docTitles.length === 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Nothing is set to <strong>Only my documents QR</strong> yet, so this card currently shows the same things as
          the open one. Change an item&apos;s &ldquo;Who sees it&rdquo; above to put it here.
        </p>
      )}

      {which === "docs" && docTitles.length > 0 && (
        <p className="text-xs text-stone-600">
          Includes: <strong>{docTitles.join(", ")}</strong>
        </p>
      )}

      {qr && (
        <div className="flex flex-col items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={which === "docs" ? "QR code including documents" : "QR code, public items only"} className="h-48 w-48" />
          <a href={url} className="break-all text-center text-xs text-accent-800 underline">
            {url}
          </a>
          <button
            type="button"
            onClick={() => saveImage(qr, which === "docs" ? "notecard-qr-documents.png" : "notecard-qr.png", "My Notecard QR")}
            className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-700 hover:border-accent-500"
          >
            Save this QR
          </button>
        </div>
      )}

      {which === "docs" && (
        <div className="space-y-2 border-t border-stone-200 pt-3">
          <p className="text-xs text-stone-600">
            {docsViews === 0
              ? "Not opened yet."
              : `Opened ${docsViews} time${docsViews === 1 ? "" : "s"}${docsLastViewed ? `, last on ${docsLastViewed}` : ""}.`}
          </p>
          {!confirmRotate ? (
            <button type="button" onClick={() => setConfirmRotate(true)} className="text-sm text-accent-800 underline">
              Replace this link
            </button>
          ) : (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs text-amber-900">
                This creates a new documents QR and kills the old one everywhere: anything printed, screenshotted or
                already forwarded stops working immediately. Your open card is unaffected. Use this if you think the
                link got away from you.
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={rotate}
                  disabled={rotating}
                  className="rounded-lg bg-accent-800 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {rotating ? "Replacing…" : "Yes, replace it"}
                </button>
                <button type="button" onClick={() => setConfirmRotate(false)} className="text-sm text-stone-600 underline">
                  Cancel
                </button>
              </div>
            </div>
          )}
          {error && <p className="text-sm text-rose-700">{error}</p>}
        </div>
      )}
    </section>
  );
}
