"use client";

// Attendee directory: private to verified attendees (speakers/sessions/
// companies stay public; the people list does not). Access uses the token
// remembered from the visitor's own match page.

import Link from "next/link";
import { useEffect, useState } from "react";
import { FilterableDirectory, type DirectoryCard } from "@/components/FilterableDirectory";
import { getStoredToken } from "@/components/planner";

type PublicAttendee = { id: string; name: string; linkedinUrl: string; roleType: string | null; photoUrl?: string | null };

export default function AttendeesDirectory() {
  const [state, setState] = useState<"loading" | "unauthed" | "ok">("loading");
  const [attendees, setAttendees] = useState<PublicAttendee[]>([]);

  useEffect(() => {
    (async () => {
      const token = getStoredToken();
      if (!token) {
        setState("unauthed");
        return;
      }
      const res = await fetch(`/api/directory/attendees?token=${encodeURIComponent(token)}`);
      if (!res.ok) {
        setState("unauthed");
        return;
      }
      setAttendees((await res.json()).attendees);
      setState("ok");
    })();
  }, []);

  if (state === "loading") return <p className="text-sm text-stone-500 py-8 text-center">Loading…</p>;

  if (state === "unauthed") {
    return (
      <div className="rounded-xl border border-stone-200 bg-white p-8 text-center space-y-3">
        <h2>The attendee list is for attendees</h2>
        <p className="text-sm text-stone-600 mx-auto max-w-md">
          To browse fellow attendees, sign up and verify your email; then open your match page once, and this list
          unlocks. Speakers, sessions, and companies stay open to everyone.
        </p>
        <Link href="/attend" className="inline-block rounded-lg bg-accent-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-800">
          Sign up (3 minutes)
        </Link>
        <p className="text-xs text-stone-500">Already signed up? Open your match link from the verification email, then come back.</p>
      </div>
    );
  }

  const cards: DirectoryCard[] = attendees.map((a) => ({
    id: a.id,
    href: `/directory/attendees/${a.id}`,
    title: a.name,
    photoUrl: a.photoUrl ?? null,
    subtitle: a.roleType?.replace(/_/g, " ") ?? "",
    tags: [],
    links: [{ label: "LinkedIn", href: a.linkedinUrl }],
  }));

  return (
    <div className="space-y-4">
      <p className="text-xs text-stone-500">
        Only attendees who opted into visibility are listed. Questionnaire answers are private: matching uses them,
        people never see them.
      </p>
      <FilterableDirectory cards={cards} searchPlaceholder="Search attendees by name or role…" />
    </div>
  );
}
