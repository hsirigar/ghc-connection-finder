// Shared definitions for QR intro-card items. A card item is either a link
// (preset or custom title) or an uploaded document. LinkedIn is not an item:
// it always comes from the profile and leads the card.

export type CardItem = {
  id: string;
  kind: string; // preset key, "other", or "document"
  title: string;
  url?: string; // http(s)/mailto/tel, absent for documents
  fileId?: string; // present for documents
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
