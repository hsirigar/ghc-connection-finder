import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { publicAttendee } from "@/lib/publicShape";
import { visibleAttendeeWhere } from "@/lib/visibility";
import { ExternalLinks, ProfileSection, ProfileShell, TagRow } from "@/components/ProfilePage";

export const dynamic = "force-dynamic";

// Only opted-in (contact_visible), verified attendees have a detail page —
// the same rule as the list view, enforced in the query (spec §5).
export default async function AttendeeDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const raw = await prisma.attendee.findFirst({ where: { id, ...visibleAttendeeWhere } });
  if (!raw) notFound();
  const a = publicAttendee(raw);

  return (
    <ProfileShell
      backHref="/directory/attendees"
      backLabel="All attendees"
      title={a.name}
      subtitle={[a.roleType.replace(/_/g, " "), a.careerStage].filter(Boolean).join(" · ")}
    >
      <ExternalLinks links={[{ label: "LinkedIn", href: a.linkedinUrl }]} />

      {a.freeTextGoal && (
        <ProfileSection title="What they're hoping to get out of GHC">
          <p className="text-sm text-stone-700">{a.freeTextGoal}</p>
        </ProfileSection>
      )}

      {a.goals.length > 0 && (
        <ProfileSection title="Goals">
          <TagRow tags={a.goals.map((g) => g.replace(/_/g, " "))} />
        </ProfileSection>
      )}

      {a.topicsOfInterest.length > 0 && (
        <ProfileSection title="Topics of interest">
          <TagRow tags={a.topicsOfInterest} />
        </ProfileSection>
      )}

      {a.skillsToHighlight.length > 0 && (
        <ProfileSection title="Skills">
          <TagRow tags={a.skillsToHighlight} />
        </ProfileSection>
      )}
    </ProfileShell>
  );
}
