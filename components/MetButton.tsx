"use client";

// "I met them" quick-capture on directory profiles (attendees, speakers):
// one tap saves the person into My people with name + LinkedIn + event-graph
// link prefilled, so the user never retypes basics. Dedupes server-side.

import Link from "next/link";
import { useState } from "react";
import { getStoredToken } from "@/components/planner";

export function MetButton({
  name,
  linkedinUrl,
  linkedAttendeeId,
  linkedSpeakerId,
  roleLabel,
}: {
  name: string;
  linkedinUrl?: string | null;
  linkedAttendeeId?: string;
  linkedSpeakerId?: string;
  roleLabel?: "student" | "recruiter" | "engineer" | "founder" | "manager" | "researcher" | "other";
}) {
  const [state, setState] = useState<"idle" | "busy" | "need-token">("idle");
  const [saved, setSaved] = useState<{ token: string; contactId: string } | null>(null);

  async function met() {
    const token = getStoredToken();
    if (!token) {
      setState("need-token");
      return;
    }
    setState("busy");
    const res = await fetch(`/api/people?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        linkedinUrl: linkedinUrl || undefined,
        linkedAttendeeId,
        linkedSpeakerId,
        roleLabel,
      }),
    });
    const d = await res.json();
    if (res.ok) setSaved({ token, contactId: d.id });
    setState("idle");
  }

  if (saved) {
    return (
      <Link
        href={`/people/${saved.token}/${saved.contactId}`}
        className="rounded-lg border border-green-300 bg-green-50 px-3 py-1.5 text-sm font-medium text-green-800"
      >
        In My people ✓ — add a note
      </Link>
    );
  }
  if (state === "need-token") {
    return (
      <span className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
        Log in (or open your match link) to save people you meet
      </span>
    );
  }
  return (
    <button
      onClick={met}
      disabled={state === "busy"}
      className="rounded-lg border border-accent-300 bg-white px-3 py-1.5 text-sm font-medium text-accent-800 hover:border-accent-500 disabled:opacity-50"
    >
      {state === "busy" ? "Saving…" : "🤝 I met them"}
    </button>
  );
}
