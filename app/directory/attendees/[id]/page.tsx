"use client";

// Attendee detail: gated like the list (attendees only), minimal by design.
// Questionnaire answers are private; the LinkedIn link is the point of this
// page, plus adding the person to your plan.

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { AddToPlan, getStoredToken } from "@/components/planner";
import { MetButton } from "@/components/MetButton";

type PublicAttendee = { id: string; name: string; linkedinUrl: string; roleType: string | null };

export default function AttendeeDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [state, setState] = useState<"loading" | "unauthed" | "notfound" | "ok">("loading");
  const [a, setA] = useState<PublicAttendee | null>(null);

  useEffect(() => {
    (async () => {
      const token = getStoredToken();
      if (!token) {
        setState("unauthed");
        return;
      }
      const res = await fetch(`/api/directory/attendees?token=${encodeURIComponent(token)}&id=${encodeURIComponent(id)}`);
      if (res.status === 401) setState("unauthed");
      else if (!res.ok) setState("notfound");
      else {
        setA((await res.json()).attendee);
        setState("ok");
      }
    })();
  }, [id]);

  if (state === "loading") return <p className="text-sm text-stone-500 py-8 text-center">Loading…</p>;
  if (state === "unauthed")
    return (
      <div className="mx-auto max-w-md text-center py-12 space-y-3">
        <h1 className="text-xl font-semibold">Attendee profiles are for attendees</h1>
        <p className="text-sm text-stone-600">
          <Link href="/attend" className="underline text-purple-800">
            Sign up
          </Link>{" "}
          and open your match page once to unlock the attendee list.
        </p>
      </div>
    );
  if (state === "notfound" || !a)
    return (
      <div className="mx-auto max-w-md text-center py-12 space-y-2">
        <h1 className="text-xl font-semibold">Not found</h1>
        <p className="text-sm text-stone-600">This attendee isn&apos;t visible or was deleted.</p>
      </div>
    );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href="/directory/attendees" className="text-sm text-purple-800 underline">
        ← All attendees
      </Link>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{a.name}</h1>
          <p className="text-sm text-stone-600 mt-1">{a.roleType?.replace(/_/g, " ") ?? ""}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <AddToPlan entityType="attendee" entityId={a.id} />
          <MetButton name={a.name} linkedinUrl={a.linkedinUrl} linkedAttendeeId={a.id} />
        </div>
      </div>
      {a.linkedinUrl && (
        <a href={a.linkedinUrl} target="_blank" rel="noopener noreferrer" className="text-purple-800 underline text-sm">
          LinkedIn ↗
        </a>
      )}
      <p className="text-xs text-stone-500">
        Questionnaire answers are private and used only for matching. If you were matched with this person, your match
        page suggests an icebreaker based on what you two share.
      </p>
    </div>
  );
}
