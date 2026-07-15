"use client";

// Session-aware navigation. "Logged in" = an access token in localStorage
// (set by logging in or opening any emailed personal link) and it persists
// until Sign out. Logged-in users get their personal pages up top; visitors
// get the signup path.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { clearStoredToken, getStoredToken, onTokenChange } from "@/components/planner";

export function NavBar() {
  const router = useRouter();
  // localStorage is an external store; the server snapshot (null) keeps
  // hydration consistent, then the client value takes over.
  const token = useSyncExternalStore(onTokenChange, getStoredToken, () => null);
  const mounted = typeof window !== "undefined";

  function signOut() {
    clearStoredToken();
    router.push("/");
  }

  const linkCls = "text-sm text-stone-700 hover:text-purple-800";

  return (
    <nav className="mx-auto max-w-5xl px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2">
      <Link href="/" className="font-semibold text-lg text-purple-800">
        GHC Connection Finder
      </Link>
      <Link href="/directory/speakers" className={linkCls}>
        Browse directory
      </Link>
      <Link href="/event" className={linkCls}>
        Event info
      </Link>

      {mounted && token ? (
        <>
          <Link href={`/matches/${token}`} className={linkCls}>
            My matches
          </Link>
          <Link href={`/plan/${token}`} className={linkCls}>
            My plan
          </Link>
          <Link href={`/people/${token}`} className={linkCls}>
            My people
          </Link>
          <Link href={`/me/${token}`} className={linkCls}>
            My profile
          </Link>
          <Link href={`/me/${token}/card`} className={linkCls}>
            My QR card
          </Link>
          <button onClick={signOut} className="text-sm text-stone-500 underline hover:text-purple-800 ml-auto">
            Sign out
          </button>
        </>
      ) : (
        <>
          <Link href="/attend" className={linkCls}>
            Get matches
          </Link>
          <Link href="/about" className={linkCls}>
            About
          </Link>
          {mounted && (
            <Link href="/login" className={`${linkCls} ml-auto`}>
              Log in
            </Link>
          )}
        </>
      )}
    </nav>
  );
}
