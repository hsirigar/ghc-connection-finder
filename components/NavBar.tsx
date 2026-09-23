"use client";

// Session-aware navigation. "Logged in" = an access token in localStorage
// (set by logging in or opening any emailed personal link) and it persists
// until Sign out.
//
// Everything except the wordmark lives behind one menu. Signed in, this was
// seven links in a row, which wrapped onto two lines on a phone and turned the
// header into the busiest thing on every page. A single button collapses that
// to two elements, and the pages themselves get to be what you look at.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clearStoredToken, getStoredToken, onTokenChange } from "@/components/planner";

export function NavBar() {
  const router = useRouter();
  // localStorage is an external store; the server snapshot (null) keeps
  // hydration consistent, then the client value takes over.
  const token = useSyncExternalStore(onTokenChange, getStoredToken, () => null);
  const mounted = typeof window !== "undefined";
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // Close on a click anywhere else and on Escape: a menu you can only shut by
  // clicking the button again is the kind of thing people quietly hate.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent | TouchEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function signOut() {
    setOpen(false);
    clearStoredToken();
    router.push("/");
  }

  const itemCls = "block rounded-md px-3 py-2 text-sm text-stone-700 hover:bg-accent-50 hover:text-accent-900";

  // Built as data so the signed-in and signed-out menus cannot drift apart.
  //
  // Account actions are deliberately absent here: Log in, Sign up and Sign out
  // sit in the header itself. Burying the two things a first-time visitor is
  // most likely to want behind a tap was the one real cost of collapsing the
  // nav, and it is not worth paying.
  const items =
    mounted && token
      ? [
          { href: `/matches/${token}`, label: "My matches" },
          { href: `/plan/${token}`, label: "My plan" },
          { href: `/people/${token}`, label: "My people" },
          { href: `/me/${token}`, label: "My profile" },
          { href: `/me/${token}/card`, label: "My QR card" },
          { href: "/directory/speakers", label: "Browse directory" },
          { href: "/event", label: "Event info" },
          { href: "/about", label: "About" },
        ]
      : [
          { href: "/directory/speakers", label: "Browse directory" },
          { href: "/event", label: "Event info" },
          { href: "/about", label: "About" },
        ];

  return (
    <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
      <Link href="/" className="text-lg font-semibold text-accent-800">
        Notecard
      </Link>

      <div className="flex items-center gap-2">
        <div className="relative" ref={wrapRef}>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={open}
            className="flex items-center gap-2 rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-700 hover:border-accent-500 hover:text-accent-900"
          >
            Menu
            <span aria-hidden className={`text-xs transition-transform ${open ? "rotate-180" : ""}`}>
              ▾
            </span>
          </button>

          {open && (
            <div
              role="menu"
              // Solid border rather than a drop shadow: the rest of the app
              // dropped its shadows, and a floating panel should not be the one
              // glossy thing left.
              className="absolute right-0 z-50 mt-2 w-56 rounded-lg border border-stone-300 bg-white p-1"
            >
              {items.map((it) => (
                <Link key={it.href} href={it.href} role="menuitem" className={itemCls} onClick={() => setOpen(false)}>
                  {it.label}
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Deliberately different weights rather than three identical pills:
            the primary action is filled, the secondary is plain text, and the
            menu is outlined. */}
        {mounted && token ? (
          <button
            type="button"
            onClick={signOut}
            className="rounded-lg px-2.5 py-1.5 text-sm text-stone-600 hover:text-accent-900"
          >
            Sign out
          </button>
        ) : (
          <>
            <Link href="/login" className="rounded-lg px-2.5 py-1.5 text-sm text-stone-700 hover:text-accent-900">
              Log in
            </Link>
            <Link
              href="/attend"
              className="rounded-lg bg-accent-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-700"
            >
              Sign up
            </Link>
          </>
        )}
      </div>
    </nav>
  );
}
