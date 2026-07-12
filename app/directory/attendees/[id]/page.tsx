import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { publicAttendee } from "@/lib/publicShape";
import { visibleAttendeeWhere } from "@/lib/visibility";
import { ExternalLinks, ProfileShell } from "@/components/ProfilePage";

export const dynamic = "force-dynamic";

// Attendee detail: public identity only. Questionnaire answers are private to
// the attendee (they see and edit their own at /me/<token>), so this page is
// intentionally minimal — the LinkedIn link is the point of it (spec §5).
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
      subtitle={a.roleType.replace(/_/g, " ")}
    >
      <ExternalLinks links={[{ label: "LinkedIn", href: a.linkedinUrl }]} />
      <p className="text-xs text-stone-500">
        Attendee questionnaire answers are private and used only for matching. Reach out on LinkedIn — if you were
        matched with this person, your match page suggests an icebreaker based on what you two share.
      </p>
    </ProfileShell>
  );
}
