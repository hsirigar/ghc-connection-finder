"use client";

// Actions on the public QR card (/c/<slug>) for the person who SCANNED it:
//  - Save the card as an image (goes to their gallery/downloads so the
//    contact isn't lost when the tab closes)
//  - "I met them": one tap saves this person into the scanner's My people,
//    prefilled with name + LinkedIn + a link into the event graph, so they
//    never retype basics (memory-layer capture with zero typing).

import Link from "next/link";
import QRCode from "qrcode";
import { useState } from "react";
import { getStoredToken } from "@/components/planner";

type CardInfo = {
  slug: string;
  name: string;
  subtitle: string;
  linkTitles: string[];
  linkedinUrl: string;
  photoUrl: string | null;
  attendeeId: string;
};

async function drawCardImage(info: CardInfo): Promise<string> {
  const W = 900;
  const H = 1240;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // background + header band
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#6b21a8";
  ctx.fillRect(0, 0, W, 210);

  // photo (same-origin, so canvas stays exportable) or initial tile
  const cx = W / 2;
  const photoY = 210;
  const r = 105;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, photoY, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (info.photoUrl) {
    try {
      const img = new Image();
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej();
        img.src = info.photoUrl!;
      });
      ctx.drawImage(img, cx - r, photoY - r, r * 2, r * 2);
    } catch {
      info.photoUrl = null;
    }
  }
  if (!info.photoUrl) {
    ctx.fillStyle = "#f3e8ff";
    ctx.fillRect(cx - r, photoY - r, r * 2, r * 2);
    ctx.fillStyle = "#7e22ce";
    ctx.font = "bold 96px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(info.name.charAt(0).toUpperCase(), cx, photoY + 6);
  }
  ctx.restore();
  ctx.strokeStyle = "#e9d5ff";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, photoY, r + 3, 0, Math.PI * 2);
  ctx.stroke();

  // name + subtitle
  ctx.fillStyle = "#1c1917";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = "bold 52px system-ui, sans-serif";
  ctx.fillText(info.name, cx, 400, W - 80);
  ctx.fillStyle = "#78716c";
  ctx.font = "28px system-ui, sans-serif";
  ctx.fillText(info.subtitle, cx, 445, W - 80);

  // link titles
  ctx.fillStyle = "#44403c";
  ctx.font = "30px system-ui, sans-serif";
  const titles = ["LinkedIn", ...info.linkTitles].slice(0, 7);
  titles.forEach((t, i) => ctx.fillText(`• ${t}`, cx, 520 + i * 44, W - 120));

  // QR to the live card
  const qrCanvas = document.createElement("canvas");
  await QRCode.toCanvas(qrCanvas, `${window.location.origin}/c/${info.slug}`, {
    width: 360,
    margin: 1,
    color: { dark: "#3b0764" },
  });
  ctx.drawImage(qrCanvas, cx - 180, 850, 360, 360);

  ctx.fillStyle = "#a8a29e";
  ctx.font = "24px system-ui, sans-serif";
  ctx.fillText(`ghcconnect.me/c/${info.slug.slice(0, 12)}…`, cx, H - 24);

  return canvas.toDataURL("image/png");
}

export function CardActions(info: CardInfo) {
  const [busy, setBusy] = useState(false);
  const [met, setMet] = useState<{ token: string; contactId: string } | null>(null);
  const [metErr, setMetErr] = useState<string | null>(null);
  const hasToken = typeof window !== "undefined" && Boolean(getStoredToken());

  async function saveImage() {
    setBusy(true);
    try {
      const url = await drawCardImage({ ...info });
      const fileName = `${info.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-ghc-card.png`;

      // Mobile-first: the Web Share API opens the native share sheet, whose
      // "Save Image" lands in the photo gallery (a bare <a download> on iOS
      // Safari often does nothing). Desktop and unsupported browsers fall
      // back to a normal download.
      try {
        const blob = await (await fetch(url)).blob();
        const file = new File([blob], fileName, { type: "image/png" });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: `${info.name} - GHC card` });
          return;
        }
      } catch {
        // user cancelled the share sheet or sharing unavailable; fall through
      }
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setBusy(false);
    }
  }

  async function metThem() {
    const token = getStoredToken();
    if (!token) return;
    setMetErr(null);
    const res = await fetch(`/api/people?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: info.name,
        linkedinUrl: info.linkedinUrl || undefined,
        linkedAttendeeId: info.attendeeId,
      }),
    });
    const d = await res.json();
    if (res.ok) setMet({ token, contactId: d.id });
    else setMetErr(d.error ?? "Could not save.");
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-center gap-3">
        <button
          onClick={saveImage}
          disabled={busy}
          className="rounded-lg bg-accent-700 px-4 py-2 text-sm font-medium text-white hover:bg-accent-800 disabled:opacity-50"
        >
          {busy ? "Preparing…" : "Save card to my gallery"}
        </button>
        {met ? (
          <Link
            href={`/people/${met.token}/${met.contactId}`}
            className="rounded-lg border border-green-300 bg-green-50 px-4 py-2 text-sm font-medium text-green-800"
          >
            Saved to My people ✓ — add a note
          </Link>
        ) : hasToken ? (
          <button
            onClick={metThem}
            className="rounded-lg border border-accent-300 bg-white px-4 py-2 text-sm font-medium text-accent-800 hover:border-accent-500"
          >
            I met them — save to My people
          </button>
        ) : (
          <Link
            href="/card"
            className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm text-stone-600 hover:border-accent-400"
          >
            Get your own card
          </Link>
        )}
      </div>
      {metErr && <p className="text-xs text-red-600 text-center">{metErr}</p>}
    </div>
  );
}
