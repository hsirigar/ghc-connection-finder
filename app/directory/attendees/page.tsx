import { prisma } from "@/lib/db";
import { publicAttendee } from "@/lib/publicShape";
import { visibleAttendeeWhere } from "@/lib/visibility";
import { FilterableDirectory, type DirectoryCard } from "@/components/FilterableDirectory";

export const dynamic = "force-dynamic";

// Attendee directory: only opted-in (contact_visible) verified attendees, and
// only their public identity — questionnaire answers are private to each
// attendee and never listed here.
export default async function AttendeesDirectory() {
  const attendees = await prisma.attendee.findMany({ where: visibleAttendeeWhere, orderBy: { name: "asc" } });

  const cards: DirectoryCard[] = attendees.map((raw) => {
    const a = publicAttendee(raw);
    return {
      id: a.id,
      href: `/directory/attendees/${a.id}`,
      title: a.name,
      subtitle: a.roleType.replace(/_/g, " "),
      tags: [],
      links: [{ label: "LinkedIn", href: a.linkedinUrl }],
    };
  });

  return (
    <div className="space-y-4">
      <p className="text-xs text-stone-500">
        Only attendees who opted into visibility are listed. Questionnaire answers are private — matching uses them,
        people never see them.
      </p>
      <FilterableDirectory cards={cards} searchPlaceholder="Search attendees by name or role…" />
    </div>
  );
}
