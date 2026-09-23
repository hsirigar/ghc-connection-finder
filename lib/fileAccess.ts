import { prisma } from "./db";
import { itemVisibility, type CardItem } from "./cardPresets";
import { newCardSlug } from "./tokens";

// Who may read an uploaded document.
//
// Until September 2026 this was a per-conversation unlock code: six characters
// the owner generated on the spot, valid 15 minutes, good for three reads. It
// was built for a threat (a resume sitting on a guessable public URL) but it
// failed the actual situation. A recruiter scans your card at a booth and
// opens it three days later, on a train, when the code is long dead. And it
// asked someone to type six characters in a noisy hall.
//
// The model now is two permanent QR codes per attendee:
//   cardSlug     - the open card. Public items only. Never any documents.
//   docsCardSlug - the same card plus everything marked "docs".
//
// No expiry, no use cap, nothing to type. The protection against a leaked
// link is rotation rather than time: regenerating docsCardSlug kills every
// copy of the old one instantly, and costs nothing to the person who scans
// the new card tomorrow. This is the same bargain as any "anyone with the
// link" share, made deliberately and with a kill switch in reach.

/**
 * May a document be served to someone presenting this card slug?
 *
 * True only when the slug is the owner's *documents* card and the file is
 * actually referenced by a docs-visibility item on it. Presenting the open
 * card slug never works, and neither does a file id that has since been
 * removed from the card or demoted to private.
 */
export async function docsCardAllowsFile(attendeeId: string, fileId: string, slug: string): Promise<boolean> {
  if (!slug) return false;
  const a = await prisma.attendee.findUnique({
    where: { id: attendeeId },
    select: { docsCardSlug: true, cardItems: true },
  });
  if (!a || a.docsCardSlug !== slug) return false;

  return parseCardItems(a.cardItems).some((it) => it.fileId === fileId && itemVisibility(it) === "docs");
}

/** Card items, tolerating a malformed column rather than throwing mid-render. */
export function parseCardItems(cardItems: string): CardItem[] {
  try {
    const parsed = JSON.parse(cardItems) as unknown;
    return Array.isArray(parsed) ? (parsed as CardItem[]) : [];
  } catch {
    return [];
  }
}

/**
 * Point the documents QR at a brand new slug.
 *
 * The kill switch that replaced expiry. Everything already printed, saved to
 * a camera roll, or forwarded stops working the moment this returns; the open
 * card is untouched, so a card already in someone's pocket still resolves to
 * the owner's public links.
 */
export async function rotateDocsCard(attendeeId: string): Promise<string> {
  const docsCardSlug = newCardSlug();
  await prisma.attendee.update({ where: { id: attendeeId }, data: { docsCardSlug } });
  return docsCardSlug;
}
