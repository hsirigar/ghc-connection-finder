"use client";

// The "I'm attending" card on the landing page.
//
// It used to always point at /attend, which is the blank signup
// questionnaire. For someone already signed in that is the wrong
// destination twice over: it looks like their answers are gone, and
// submitting it would have re-entered the claim flow for an account they
// already hold. Signed in, the same card goes to their own profile, where the
// questionnaire is shown filled in and editable.

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { getStoredToken, onTokenChange } from "@/components/planner";

export function AttendingLink({ className, children }: { className?: string; children: React.ReactNode }) {
  // Same pattern as NavBar: localStorage is an external store, and the server
  // snapshot (null) keeps hydration consistent before the client value
  // arrives. Rendering /attend first means an unauthenticated visitor sees
  // the right link immediately and a signed-in one swaps on hydration.
  const token = useSyncExternalStore(onTokenChange, getStoredToken, () => null);
  const mounted = typeof window !== "undefined";
  const href = mounted && token ? `/me/${token}` : "/attend";

  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}
