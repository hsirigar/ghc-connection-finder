"use client";

// Client-side plumbing for the planner: the attendee's access token is
// remembered in localStorage when they visit their match page, so "Add to my
// plan" works from any public page afterwards. The token never leaves the
// browser except to this site's own API.

import { useEffect, useState } from "react";

const KEY = "ghc_access_token";
const TOKEN_EVENT = "ghc-token-change";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function clearStoredToken(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
  // Signing out has to clear the offline copies too. The service worker keeps
  // matches/plan/profile pages for use at the venue, and those pages are
  // reachable by URL alone, so leaving them cached would show the next person
  // holding this phone everything the owner just signed out of.
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "clear-private" });
  } catch {
    // no service worker (dev, unsupported browser): nothing cached anyway
  }
  window.dispatchEvent(new Event(TOKEN_EVENT));
}

/** Re-render subscribers (the nav bar) when the session token changes. */
export function onTokenChange(cb: () => void): () => void {
  window.addEventListener(TOKEN_EVENT, cb);
  window.addEventListener("storage", cb); // other tabs
  return () => {
    window.removeEventListener(TOKEN_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Invisible: drops the token into localStorage when a tokened page renders. */
export function TokenSaver({ token }: { token: string }) {
  useEffect(() => {
    try {
      localStorage.setItem(KEY, token);
    } catch {
      // private browsing; planner buttons will just prompt for the match link
    }
    window.dispatchEvent(new Event(TOKEN_EVENT));
  }, [token]);
  return null;
}

export function AddToPlan({
  entityType,
  entityId,
  small,
}: {
  entityType: "session" | "speaker" | "company" | "attendee";
  entityId: string;
  small?: boolean;
}) {
  const [state, setState] = useState<"idle" | "busy" | "added" | "need-token">("idle");

  async function add(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const token = getStoredToken();
    if (!token) {
      setState("need-token");
      return;
    }
    setState("busy");
    const res = await fetch(`/api/plan?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entityType, entityId }),
    });
    setState(res.ok ? "added" : "need-token");
  }

  const base = small
    ? "rounded-full border px-2.5 py-0.5 text-xs"
    : "rounded-lg border px-3 py-1.5 text-sm";

  if (state === "added")
    return <span className={`${base} border-green-300 bg-green-50 text-green-800`}>In your plan ✓</span>;
  if (state === "need-token")
    return (
      <span className={`${base} border-amber-300 bg-amber-50 text-amber-800`} title="Open your match link first so we know whose plan this is">
        Open your match link first
      </span>
    );
  return (
    <button onClick={add} disabled={state === "busy"} className={`${base} border-stone-300 bg-white text-accent-800 hover:border-accent-400 disabled:opacity-50`}>
      {state === "busy" ? "Adding…" : "+ Add to my plan"}
    </button>
  );
}
