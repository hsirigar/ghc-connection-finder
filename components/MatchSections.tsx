"use client";

// Match results UI: each section shows its strongest matches first with a
// "See all" toggle, so the page reads as a digest instead of a data dump.

import Link from "next/link";
import { useState } from "react";
import { AddToPlan } from "@/components/planner";
import { Avatar } from "@/components/Avatar";

const PREVIEW_COUNT = 6;

export type MatchCardData = {
  id: string;
  href?: string;
  // Present only for people who chose to show a face. Purely decorative:
  // ranking never sees it.
  photoUrl?: string | null;
  percent: number;
  title: string;
  subtitle?: string;
  why: string;
  icebreaker?: string;
  prep?: string;
  tags: string[];
  linkedin?: string;
  website?: string;
  plan?: { entityType: "session" | "speaker" | "company" | "attendee"; entityId: string };
};

export function MatchSection({
  title,
  blurb,
  emptyText,
  cards,
}: {
  title: string;
  // Optional, and usually absent. A heading that has to be explained is
  // normally a heading that needs rewriting; the few blurbs left carry
  // something the reader genuinely cannot infer from the cards.
  blurb?: string;
  emptyText: string;
  cards: MatchCardData[];
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? cards : cards.slice(0, PREVIEW_COUNT);

  return (
    <section className="space-y-3">
      <div>
        <h2>{title}</h2>
        {blurb && <p className="text-sm text-stone-500">{blurb}</p>}
      </div>
      {cards.length === 0 ? (
        <p className="text-sm text-stone-500 rounded-lg border border-dashed border-stone-300 px-4 py-3">{emptyText}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {shown.map((c) => (
              <MatchCard key={c.id} card={c} />
            ))}
          </div>
          {cards.length > PREVIEW_COUNT && (
            <button
              onClick={() => setExpanded(!expanded)}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm text-accent-800 hover:border-accent-400"
            >
              {expanded ? "Show fewer" : `See all ${cards.length} matches`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function MatchCard({ card: c }: { card: MatchCardData }) {
  const inner = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {c.photoUrl !== undefined && <Avatar name={c.title} photoUrl={c.photoUrl} size={40} />}
          <div>
            <p className="font-medium text-accent-900">{c.title}</p>
            {c.subtitle && <p className="text-xs text-stone-500">{c.subtitle}</p>}
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-accent-100 text-accent-800 text-xs font-semibold px-2.5 py-1">
          {c.percent}% match
        </span>
      </div>
      <div className="text-sm text-stone-700 mt-2 space-y-1.5">
        <p>{c.why}</p>
        {c.icebreaker && <p className="text-stone-500 italic">Icebreaker: {c.icebreaker}</p>}
        {c.prep && (
          <p className="rounded bg-amber-50 border border-amber-200 px-2 py-1 text-amber-900">
            <span className="font-medium">Prep:</span> {c.prep}
          </p>
        )}
      </div>
      {c.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {c.tags.slice(0, 6).map((t) => (
            <span key={t} className="rounded-full bg-stone-100 text-stone-600 text-xs px-2 py-0.5">
              {t}
            </span>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center gap-3 text-xs">
        {c.linkedin && (
          <ExternalMini href={c.linkedin} label="LinkedIn" />
        )}
        {c.website && <ExternalMini href={c.website} label="Website" />}
        {c.plan && <AddToPlan small entityType={c.plan.entityType} entityId={c.plan.entityId} />}
      </div>
    </>
  );

  const cls = "rounded-xl border border-stone-200 bg-white p-4";
  if (c.href) {
    return (
      <Link href={c.href} className={`${cls} block hover:border-accent-400 transition`}>
        {inner}
      </Link>
    );
  }
  return <div className={cls}>{inner}</div>;
}

function ExternalMini({ href, label }: { href: string; label: string }) {
  return (
    <span
      role="link"
      tabIndex={0}
      className="text-accent-800 underline cursor-pointer"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        window.open(href, "_blank", "noopener,noreferrer");
      }}
    >
      {label}
    </span>
  );
}
