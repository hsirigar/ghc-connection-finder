import { prisma } from "@/lib/db";
import { publicAttendee } from "@/lib/publicShape";
import { visibleAttendeeWhere } from "@/lib/visibility";
import { FilterableDirectory, type DirectoryCard } from "@/components/FilterableDirectory";

export const dynamic = "force-dynamic";

// Attendee directory respects contact_visible (spec §11): only attendees who
// opted in are listed, and only their public shape is sent to the browser.
export default async function AttendeesDirectory() {
  const attendees = await prisma.attendee.findMany({ where: visibleAttendeeWhere, orderBy: { name: "asc" } });

  const cards: DirectoryCard[] = attendees.map((raw) => {
    const a = publicAttendee(raw);
    return {
      id: a.id,
      href: `/directory/attendees/${a.id}`,
      title: a.name,
      subtitle: [a.roleType.replace(/_/g, " "), a.careerStage].filter(Boolean).join(" · "),
      body: a.freeTextGoal,
      tags: [...new Set([...a.topicsOfInterest, ...a.goals.map((g) => g.replace(/_/g, " "))])],
      links: [{ label: "LinkedIn", href: a.linkedinUrl }],
    };
  });

  return <FilterableDirectory cards={cards} searchPlaceholder="Search attendees by name, goals, topics…" />;
}
