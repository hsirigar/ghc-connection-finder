"use client";

// The owner's half of selective sharing: generate a short-lived code that
// opens the locked items on your card for the person standing in front of you.
//
// Two ways to hand it over, because career-fair conditions are hostile: show
// the extras QR (they scan, everything opens), or read the six characters out
// loud (works when their camera is busy, the lighting is bad, or they are
// already looking at your plain card).

import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import type { GrantView } from "@/lib/fileAccess";

const TTL_CHOICES = [
  { minutes: 15, label: "15 min" },
  { minutes: 60, label: "1 hour" },
  { minutes: 480, label: "8 hours" },
];

export function ShareExtras({ token, slug, lockedTitles }: { token: string; slug: string; lockedTitles: string[] }) {
  const [grants, setGrants] = useState<GrantView[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ttl, setTtl] = useState(15);
  const [maxUses, setMaxUses] = useState(1);
  const [label, setLabel] = useState("");
  const [qr, setQr] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await fetch(`/api/card/grants?token=${encodeURIComponent(token)}`);
    if (res.ok) setGrants((await res.json()).grants);
  }, [token]);

  // Initial fetch. The await before setGrants matters: state must not be set
  // synchronously in an effect body (it cascades renders), and dropping the
  // result after unmount avoids updating a component that is gone.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch(`/api/card/grants?token=${encodeURIComponent(token)}`);
      if (cancelled || !res.ok) return;
      const d = await res.json();
      if (!cancelled) setGrants(d.grants);
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  // One QR per live code, pointing at the card with the code pre-applied.
  useEffect(() => {
    grants.forEach((g) => {
      if (qr[g.id]) return;
      QRCode.toDataURL(`${window.location.origin}/c/${slug}?k=${g.code}`, {
        width: 320,
        margin: 2,
        color: { dark: "#3b0764" },
      }).then((url) => setQr((prev) => ({ ...prev, [g.id]: url })));
    });
  }, [grants, slug, qr]);

  async function create() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/card/grants?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ttlMinutes: ttl, maxUses, label: label.trim() || undefined }),
    });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(d.error ?? "Could not create a code.");
      return;
    }
    setLabel("");
    await load();
  }

  async function revoke(id: string) {
    setBusy(true);
    await fetch(`/api/card/grants?token=${encodeURIComponent(token)}&id=${encodeURIComponent(id)}`, { method: "DELETE" });
    setBusy(false);
    await load();
  }

  if (lockedTitles.length === 0) {
    return (
      <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
        <p className="font-medium text-stone-800">Sharing a resume with only some people?</p>
        <p className="mt-1 text-xs">
          Set any item above to <strong>Only with an unlock code</strong>. It stays off your public card, and you
          release it per conversation with a code or a second QR.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-accent-200 bg-accent-50 p-4 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-accent-900">🔒 Share {lockedTitles.join(", ")}</h3>
        <p className="mt-1 text-xs text-accent-900">
          Anyone scanning your card sees your links, never these. Make a code when you want to hand{" "}
          {lockedTitles.length === 1 ? "it" : "them"} to someone; it expires on its own.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-accent-900">
          <span className="block mb-1">Expires in</span>
          <select
            value={ttl}
            onChange={(e) => setTtl(Number(e.target.value))}
            className="rounded-lg border border-accent-300 bg-white px-2 py-1 text-xs"
          >
            {TTL_CHOICES.map((c) => (
              <option key={c.minutes} value={c.minutes}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-accent-900">
          <span className="block mb-1">People</span>
          <select
            value={maxUses}
            onChange={(e) => setMaxUses(Number(e.target.value))}
            className="rounded-lg border border-accent-300 bg-white px-2 py-1 text-xs"
          >
            {[1, 2, 3, 5, 10].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-accent-900 flex-1 min-w-[10rem]">
          <span className="block mb-1">Note to yourself (optional)</span>
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Stripe recruiter"
            maxLength={60}
            className="w-full rounded-lg border border-accent-300 bg-white px-2 py-1 text-xs"
          />
        </label>
        <button
          onClick={create}
          disabled={busy}
          className="rounded-lg bg-accent-700 px-4 py-2 text-sm font-medium text-white hover:bg-accent-800 disabled:opacity-50"
        >
          Create unlock code
        </button>
      </div>

      <p aria-live="polite" className="text-xs text-red-700">
        {error ?? ""}
      </p>

      {grants.length > 0 && (
        <ul className="space-y-3">
          {grants.map((g) => (
            <li key={g.id} className="rounded-lg border border-accent-200 bg-white p-3">
              <div className="flex items-center gap-3">
                {qr[g.id] && (
                  // eslint-disable-next-line @next/next/no-img-element -- locally generated data URL
                  <img src={qr[g.id]} alt={`QR for unlock code ${g.code}`} className="h-24 w-24" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-2xl font-bold tracking-widest text-accent-900">{g.code}</p>
                  <p className="text-xs text-stone-600">
                    {g.uses} of {g.maxUses} used · expires {new Date(g.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                    {g.label ? ` · ${g.label}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-stone-500">They scan this code, or type it on your card.</p>
                </div>
                <button onClick={() => revoke(g.id)} disabled={busy} className="text-xs text-red-600 underline disabled:opacity-50">
                  revoke
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
