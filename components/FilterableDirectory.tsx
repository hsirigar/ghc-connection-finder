"use client";

// Client-side search + tag filtering for the directory pages (spec §11).
// The full dataset is small (hundreds of rows), so shipping it to the browser
// and filtering there is simpler and snappier than server-side querying.

import Link from "next/link";
import { useMemo, useState } from "react";
import { inputClass } from "@/components/forms";
import { Avatar } from "@/components/Avatar";

export type DirectoryCard = {
  id: string;
  /** Detail page for this entry; the whole card is clickable. */
  href: string;
  title: string;
  subtitle?: string;
  /** Shown beside the name when the person chose to publish a photo. */
  photoUrl?: string | null;
  body?: string;
  tags: string[];
  links: { label: string; href: string }[];
  badge?: string;
};

export function FilterableDirectory({ cards, searchPlaceholder }: { cards: DirectoryCard[]; searchPlaceholder: string }) {
  const [query, setQuery] = useState("");
  const [activeTag, setActiveTag] = useState<string | null>(null);

  // Most common tags across the dataset become the filter chips.
  const topTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of cards) for (const t of c.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([t]) => t);
  }, [cards]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter((c) => {
      if (activeTag && !c.tags.some((t) => t.toLowerCase() === activeTag.toLowerCase())) return false;
      if (!q) return true;
      const hay = [c.title, c.subtitle ?? "", c.body ?? "", ...c.tags].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [cards, query, activeTag]);

  return (
    <div className="space-y-4">
      <input className={inputClass} placeholder={searchPlaceholder} value={query} onChange={(e) => setQuery(e.target.value)} />
      {topTags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {topTags.map((t) => (
            <button
              key={t}
              onClick={() => setActiveTag(activeTag === t ? null : t)}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                activeTag === t ? "border-accent-600 bg-accent-600 text-white" : "border-stone-300 bg-white text-stone-600 hover:border-accent-400"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-stone-500">
        {filtered.length} of {cards.length} shown
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {filtered.map((c) => (
          <Link
            key={c.id}
            href={c.href}
            className="block rounded-xl border border-stone-200 bg-white p-4 hover:border-accent-400 transition"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-3">
                {c.photoUrl !== undefined && <Avatar name={c.title} photoUrl={c.photoUrl} size={40} />}
                <div>
                  <p className="font-medium text-accent-900">{c.title}</p>
                  {c.subtitle && <p className="text-xs text-stone-500">{c.subtitle}</p>}
                </div>
              </div>
              {c.badge && <span className="shrink-0 rounded-full bg-stone-100 text-stone-600 text-xs px-2 py-0.5">{c.badge}</span>}
            </div>
            {c.body && <p className="text-sm text-stone-700 mt-2 line-clamp-4">{c.body}</p>}
            {c.tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {c.tags.slice(0, 8).map((t) => (
                  <span key={t} className="rounded-full bg-stone-100 text-stone-600 text-xs px-2 py-0.5">
                    {t}
                  </span>
                ))}
              </div>
            )}
            {c.links.length > 0 && (
              <div className="mt-2 flex gap-3 text-xs">
                {c.links.map((l) => (
                  <span
                    key={l.href}
                    role="link"
                    tabIndex={0}
                    className="text-accent-800 underline cursor-pointer"
                    onClick={(e) => {
                      // External links inside a card that is itself a Link.
                      e.preventDefault();
                      e.stopPropagation();
                      window.open(l.href, "_blank", "noopener,noreferrer");
                    }}
                  >
                    {l.label}
                  </span>
                ))}
              </div>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
