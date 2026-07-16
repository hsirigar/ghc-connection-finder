import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { track } from "@/lib/track";
import { CardActions } from "@/components/CardActions";
import { CardItemIcon } from "@/components/CardIcons";
import type { CardItem } from "@/lib/cardPresets";

export const dynamic = "force-dynamic";

// The public QR intro card: what a stranger sees after scanning someone's
// code at the event. Photo, name, role, and a tappable grid of the links the
// owner chose to share. Deliberately shows nothing else (no questionnaire
// data), and only what the owner explicitly put on the card.
export default async function PublicCard({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = await prisma.attendee.findUnique({ where: { cardSlug: slug } });
  if (!a || !a.emailVerified) notFound();
  const items: CardItem[] = JSON.parse(a.cardItems);
  track("card_viewed", { attendeeId: a.id });

  const allItems: (CardItem & { href: string })[] = [
    { id: "linkedin", kind: "linkedin", title: "LinkedIn", url: a.linkedinUrl, href: a.linkedinUrl },
    ...items.map((it) => ({ ...it, href: it.kind === "document" ? `/api/files/${it.fileId}` : it.url! })),
  ].filter((it) => it.href);

  return (
    <div className="mx-auto max-w-sm py-6 text-center space-y-6">
      {a.photoFileId ? (
        // eslint-disable-next-line @next/next/no-img-element -- DB-served photo; next/image adds nothing here
        <img
          src={`/api/files/${a.photoFileId}`}
          alt={a.name}
          className="mx-auto h-32 w-32 rounded-full object-cover border-4 border-purple-200 shadow"
        />
      ) : (
        <div className="mx-auto flex h-32 w-32 items-center justify-center rounded-full bg-purple-100 text-4xl font-bold text-purple-700 border-4 border-purple-200">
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
            className="flex flex-col items-center gap-1.5 rounded-xl border border-stone-200 bg-white p-4 shadow-sm hover:border-purple-400 hover:shadow transition"
          >
            <CardItemIcon kind={it.kind} title={it.title} />
            <span className="text-xs text-stone-700 break-words w-full">{it.title}</span>
          </a>
        ))}
      </div>

      <CardActions
        slug={a.cardSlug}
        name={a.name}
        subtitle={a.eventRole === "speaker" ? "Speaker · GHC 2026" : "Grace Hopper Celebration 2026"}
        linkTitles={items.map((it) => it.title)}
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
