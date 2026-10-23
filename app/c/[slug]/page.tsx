import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { track } from "@/lib/track";
import { CardActions } from "@/components/CardActions";
import { CardItemIcon } from "@/components/CardIcons";
import { parseCardItems } from "@/lib/fileAccess";
import { itemVisibility, type CardItem } from "@/lib/cardPresets";

export const dynamic = "force-dynamic";

// The public QR intro card: what a stranger sees after scanning someone's
// code at the event. Photo, name, role, and a tappable grid of the links the
// owner chose to share. Deliberately shows nothing else (no questionnaire
// data), and only what the owner explicitly put on the card.
//
// One URL, two cards. The slug decides which:
//   cardSlug     - the open card. Public items only.
//   docsCardSlug - the same card plus items marked "docs" (a resume, say).
//
// An item marked "docs" is not merely hidden on the open card, it is absent:
// its file URL is never emitted there, so there is nothing on the page to
// fish out. "private" items appear on neither. Documents have no expiry and
// no use cap by design, because the person who scans this at a booth may well
// open it days later; the owner's protection is rotating the documents slug,
// which kills every old copy at once.
export default async function PublicCard({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await prisma.attendee.findFirst({
    where: { OR: [{ cardSlug: slug }, { docsCardSlug: slug }] },
  });
  if (!a || !a.emailVerified) notFound();

  // Which of the two cards was scanned. Compared against the stored slug
  // rather than inferred from anything in the request.
  const showDocs = a.docsCardSlug === slug;
  const items: CardItem[] = parseCardItems(a.cardItems);
  track(showDocs ? "docs_card_viewed" : "card_viewed", { attendeeId: a.id });

  const visibleItems = items.filter((it) => {
    const v = itemVisibility(it);
    return v === "public" || (v === "docs" && showDocs);
  });

  const allItems: (CardItem & { href: string })[] = [
    { id: "linkedin", kind: "linkedin", title: "LinkedIn", url: a.linkedinUrl, href: a.linkedinUrl },
    ...visibleItems.map((it) => ({
      ...it,
      href:
        it.kind === "document"
          ? // The documents slug is the credential: /api/files re-checks that
            // it really is this owner's documents card and that the file is
            // still on it, so a stale or demoted file id stops resolving.
            `/api/files/${it.fileId}?c=${encodeURIComponent(slug)}`
          : it.url!,
    })),
  ].filter((it) => it.href);

  return (
    <div className="mx-auto max-w-sm py-6 text-center space-y-6">
      {a.photoFileId ? (
        // eslint-disable-next-line @next/next/no-img-element -- DB-served photo; next/image adds nothing here
        <img
          src={`/api/files/${a.photoFileId}`}
          alt={a.name}
          className="mx-auto h-32 w-32 rounded-full object-cover border-4 border-accent-200 shadow"
        />
      ) : (
        <div className="mx-auto flex h-32 w-32 items-center justify-center rounded-full bg-accent-100 text-4xl font-bold text-accent-700 border-4 border-accent-200">
          {a.name.charAt(0).toUpperCase()}
        </div>
      )}
      <div>
        <h1>{a.name}</h1>
        {/* Was "Grace Hopper Celebration 2026". The card is no longer tied
            to one event, so the line shows the owner's own school or
            company, when they gave one. */}
        {a.organization && <p className="text-sm text-stone-500">{a.organization}</p>}
      </div>

      <div className="grid grid-cols-3 gap-3">
        {allItems.map((it) => (
          <a
            key={it.id}
            href={it.href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col items-center gap-1.5 rounded-xl border border-stone-200 bg-white p-4 hover:border-accent-400 transition"
          >
            <CardItemIcon kind={it.kind} title={it.title} />
            <span className="text-xs text-stone-700 break-words w-full">{it.title}</span>
          </a>
        ))}
      </div>

      {showDocs && visibleItems.some((it) => it.kind === "document") && (
        <p className="rounded-xl border border-accent-200 bg-accent-50 px-4 py-2 text-xs text-accent-900">
          This card includes {a.name.split(" ")[0]}&apos;s documents. The link keeps working, so you can come back to it
          later.
        </p>
      )}

      <CardActions
        slug={a.cardSlug}
        name={a.name}
        subtitle={a.organization ?? ""}
        linkTitles={visibleItems.map((it) => it.title)}
        linkedinUrl={a.linkedinUrl}
        photoUrl={a.photoFileId ? `/api/files/${a.photoFileId}` : null}
        attendeeId={a.id}
      />

      <p className="text-xs text-stone-400">
        Made with Notecard
      </p>
    </div>
  );
}
