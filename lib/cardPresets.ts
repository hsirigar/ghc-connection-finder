// Shared definitions for QR intro-card items. A card item is either a link
// (preset or custom title) or an uploaded document. LinkedIn is not an item:
// it always comes from the profile and leads the card.

/**
 * Who sees an item when someone scans the card.
 *   public  - shown to anyone who scans (the default for links)
 *   unlock  - listed but locked; released only by a live unlock code
 *             (the default for documents, so a resume is never on a public URL)
 *   private - not on the card at all; kept to send to specific people later
 */
export type CardVisibility = "public" | "unlock" | "private";

export type CardItem = {
  id: string;
  kind: string; // preset key, "other", or "document"
  title: string;
  url?: string; // http(s)/mailto/tel, absent for documents
  fileId?: string; // present for documents
  visibility?: CardVisibility;
};

/**
 * Visibility of an item, filling in the default for cards saved before the
 * field existed. Documents default to "unlock" rather than "public": that is
 * a deliberate one-way change in behaviour for older cards, because the
 * alternative is leaving resumes on guessable public URLs.
 */
export function itemVisibility(item: Pick<CardItem, "kind" | "visibility">): CardVisibility {
  if (item.visibility) return item.visibility;
  return item.kind === "document" ? "unlock" : "public";
}

export const VISIBILITY_LABELS: Record<CardVisibility, string> = {
  public: "Everyone who scans",
  unlock: "Only with an unlock code",
  private: "Nobody (hidden from the card)",
};

export const CARD_PRESETS: { kind: string; label: string; placeholder: string; scheme?: "mailto" | "tel" }[] = [
  { kind: "github", label: "GitHub", placeholder: "https://github.com/you" },
  { kind: "email", label: "Email", placeholder: "you@example.com", scheme: "mailto" },
  { kind: "website", label: "Website / Portfolio", placeholder: "https://yoursite.com" },
  { kind: "x", label: "X (Twitter)", placeholder: "https://x.com/you" },
  { kind: "instagram", label: "Instagram", placeholder: "https://instagram.com/you" },
  { kind: "scholar", label: "Google Scholar", placeholder: "https://scholar.google.com/citations?user=..." },
  { kind: "phone", label: "Phone", placeholder: "+1 555 123 4567", scheme: "tel" },
];

export const MAX_CARD_ITEMS = 30;

/** Normalize raw user input into a clickable URL for the given item. */
export function normalizeItemUrl(kind: string, raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const preset = CARD_PRESETS.find((p) => p.kind === kind);
  if (preset?.scheme === "mailto") {
    const addr = v.replace(/^mailto:/i, "");
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr) ? `mailto:${addr}` : null;
  }
  if (preset?.scheme === "tel") {
    const num = v.replace(/^tel:/i, "").replace(/[^\d+()\- ]/g, "");
    return num.replace(/\D/g, "").length >= 7 ? `tel:${num.replace(/[() \-]/g, "")}` : null;
  }
  const withProto = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withProto);
    return u.protocol === "http:" || u.protocol === "https:" ? withProto : null;
  } catch {
    return null;
  }
}
