import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { track } from "@/lib/track";
import { CardActions } from "@/components/CardActions";
import { CardItemIcon } from "@/components/CardIcons";
import { UnlockPanel } from "@/components/UnlockPanel";
import { checkUnlockCode, consumeGrant } from "@/lib/fileAccess";
import { itemVisibility, type CardItem } from "@/lib/cardPresets";

export const dynamic = "force-dynamic";

// The public QR intro card: what a stranger sees after scanning someone's
// code at the event. Photo, name, role, and a tappable grid of the links the
// owner chose to share. Deliberately shows nothing else (no questionnaire
// data), and only what the owner explicitly put on the card.
//
// Items marked "unlock" (documents, by default) are not rendered as links at
// all unless the visitor arrived with a valid ?k= code that the owner handed
// out for this conversation. "private" items never appear. The locked items'
// file URLs are never emitted to an un-unlocked visitor, so the lock is not a
// UI convention: there is nothing on the page to fish out.
export default async function PublicCard({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ k?: string }>;
}) {
  const { slug } = await params;
  const { k } = await searchParams;
  const a = await prisma.attendee.findUnique({ where: { cardSlug: slug } });
  if (!a || !a.emailVerified) notFound();
  const items: CardItem[] = JSON.parse(a.cardItems);
  track("card_viewed", { attendeeId: a.id });

  const lockedItems = items.filter((it) => itemVisibility(it) === "unlock");

  // An unlock counts once per visit that presents a valid code, not once per
  // file fetched, so "3 uses" means three people.
  let unlocked = false;
  let unlockFailed = false;
  if (k) {
    const fwd = (await headers()).get("x-forwarded-for");
    const ip = (fwd ? fwd.split(",")[0].trim() : "") || "unknown";
    const result = await checkUnlockCode(ip, a.id, k);
    if (result.ok) {
      unlocked = true;
      await consumeGrant(result.grantId);
      track("card_unlocked", { attendeeId: a.id });
    } else {
      unlockFailed = true;
    }
  }

  const visibleItems = items.filter((it) => {
    const v = itemVisibility(it);
    return v === "public" || (v === "unlock" && unlocked);
  });

  const allItems: (CardItem & { href: string })[] = [
    { id: "linkedin", kind: "linkedin", title: "LinkedIn", url: a.linkedinUrl, href: a.linkedinUrl },
    ...visibleItems.map((it) => ({
      ...it,
      href:
        it.kind === "document"
          ? `/api/files/${it.fileId}${unlocked ? `?k=${encodeURIComponent(k ?? "")}` : ""}`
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
        <h1 className="text-2xl font-bold">{a.name}</h1>
        <p className="text-sm text-stone-500">{a.eventRole === "speaker" ? "Speaker · " : ""}Grace Hopper Celebration 2026</p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {allItems.map((it) => (
          <a
            key={it.id}
            href={it.href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-col items-center gap-1.5 rounded-xl border border-stone-200 bg-white p-4 shadow-sm hover:border-accent-400 hover:shadow transition"
          >
            <CardItemIcon kind={it.kind} title={it.title} />
            <span className="text-xs text-stone-700 break-words w-full">{it.title}</span>
          </a>
        ))}
      </div>

      {unlocked && lockedItems.length > 0 && (
        <p className="rounded-xl border border-accent-200 bg-accent-50 px-4 py-2 text-xs text-accent-900">
          Unlocked for you: {lockedItems.map((it) => it.title).join(", ")}. Save {lockedItems.length === 1 ? "it" : "them"} now;
          this code expires.
        </p>
      )}

      {!unlocked && (
        <UnlockPanel slug={a.cardSlug} lockedTitles={lockedItems.map((it) => it.title)} failed={unlockFailed} />
      )}

      <CardActions
        slug={a.cardSlug}
        name={a.name}
        subtitle={a.eventRole === "speaker" ? "Speaker · GHC 2026" : "Grace Hopper Celebration 2026"}
        linkTitles={visibleItems.map((it) => it.title)}
        linkedinUrl={a.linkedinUrl}
        photoUrl={a.photoFileId ? `/api/files/${a.photoFileId}` : null}
        attendeeId={a.id}
      />

      <p className="text-xs text-stone-400">
        Met at GHC · card by GHC Connection Finder
      </p>
    </div>
  );
}
