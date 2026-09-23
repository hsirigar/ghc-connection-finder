// Shared definitions for QR intro-card items. A card item is either a link
// (preset or custom title) or an uploaded document. LinkedIn is not an item:
// it always comes from the profile and leads the card.

/**
 * Who sees an item when someone scans a card. Every attendee has two QR codes
 * and this chooses which of them an item appears on.
 *   public  - on both cards, so anyone who scans either sees it
 *   docs    - only on the documents QR (the default for documents, so a resume
 *             is never on the card you show to everyone)
 *   private - on neither card; kept to send to specific people later
 *
 * "docs" was called "unlock" until September 2026, when per-conversation
 * unlock codes were replaced by a second QR. Stored cards may still carry the
 * old value, so itemVisibility() maps it.
 */
export type CardVisibility = "public" | "docs" | "private";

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
 * field existed and translating the retired "unlock" value. Documents default
 * to "docs" rather than "public", because the alternative is leaving resumes
 * on the card handed to everyone.
 */
export function itemVisibility(item: Pick<CardItem, "kind" | "visibility">): CardVisibility {
  // Cards written before the two-QR change stored "unlock". Same intent:
  // not on the open card.
  if ((item.visibility as string) === "unlock") return "docs";
  if (item.visibility) return item.visibility;
  return item.kind === "document" ? "docs" : "public";
}

export const VISIBILITY_LABELS: Record<CardVisibility, string> = {
  public: "Everyone who scans",
  docs: "Only my documents QR",
  private: "Nobody (hidden from both cards)",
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
