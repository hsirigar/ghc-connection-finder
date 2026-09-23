import { prisma } from "@/lib/db";
import { publicSpeaker } from "@/lib/publicShape";
import { visibleSpeakerWhere } from "@/lib/visibility";
import { FilterableDirectory, type DirectoryCard } from "@/components/FilterableDirectory";

export const dynamic = "force-dynamic";

export default async function SpeakersDirectory() {
  const speakers = await prisma.speaker.findMany({ where: visibleSpeakerWhere, include: { sessions: true }, orderBy: { name: "asc" } });

  const cards: DirectoryCard[] = speakers.map((raw) => {
    const s = publicSpeaker(raw);
    return {
      id: s.id,
      href: `/directory/speakers/${s.id}`,
      title: s.name,
      photoUrl: s.photoUrl ?? null,
      subtitle: [s.title, s.company].filter(Boolean).join(" · "),
      body: s.sessions.map((x) => `${x.sessionTitle}${x.sessionTime ? ` (${x.sessionTime})` : ""}: ${x.sessionAbstract}`).join(" • "),
      tags: [...new Set(s.sessions.flatMap((x) => x.topics))],
      links: s.linkedinUrl ? [{ label: "LinkedIn", href: s.linkedinUrl }] : [],
      badge: s.sessions.length > 0 ? `${s.sessions.length} session${s.sessions.length > 1 ? "s" : ""}` : undefined,
    };
  });

  return <FilterableDirectory cards={cards} searchPlaceholder="Search speakers, sessions, abstracts…" />;
}
