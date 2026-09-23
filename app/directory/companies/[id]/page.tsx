import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { publicCompany } from "@/lib/publicShape";
import { visibleCompanyWhere } from "@/lib/visibility";
import { ExternalLinks, ProfileSection, ProfileShell, TagRow } from "@/components/ProfilePage";
import { AddToPlan } from "@/components/planner";

export const dynamic = "force-dynamic";

export default async function CompanyDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const raw = await prisma.company.findFirst({ where: { id, ...visibleCompanyWhere } });
  if (!raw) notFound();
  const c = publicCompany(raw);
  const enriched = c.rolesHiring.length > 0 || c.skillsSought.length > 0;

  return (
    <ProfileShell
      backHref="/directory/companies"
      backLabel="All companies"
      title={c.name}
      subtitle={c.boothLocation ? `Booth: ${c.boothLocation}` : undefined}
    >
      <div className="flex items-center gap-4">
        <ExternalLinks
          links={[
            { label: "Website", href: c.companyWebsite },
            { label: "LinkedIn", href: c.companyLinkedin },
          ]}
        />
        <AddToPlan entityType="company" entityId={c.id} small />
      </div>

      {c.focusAreas.length > 0 && (
        <ProfileSection title="Focus areas">
          <TagRow tags={c.focusAreas} />
        </ProfileSection>
      )}

      {c.rolesHiring.length > 0 && (
        <ProfileSection title="Roles hiring at GHC">
          <TagRow tags={c.rolesHiring} />
        </ProfileSection>
      )}

      {c.seniorityLevels.length > 0 && (
        <ProfileSection title="Seniority levels">
          <TagRow tags={c.seniorityLevels.map((l) => l.replace(/_/g, " "))} />
        </ProfileSection>
      )}

      {c.skillsSought.length > 0 && (
        <ProfileSection title="Skills they look for">
          <TagRow tags={c.skillsSought} />
        </ProfileSection>
      )}

      {c.prepNotes && (
        <ProfileSection title="Notes">
          <p className="text-sm text-stone-700">{c.prepNotes}</p>
        </ProfileSection>
      )}

      {!enriched && (
        <p className="text-xs text-stone-500">
          Imported from the official GHC exhibitor list. Role and skill details appear once the company{" "}
          <Link href="/company" className="underline text-accent-800">
            claims this listing
          </Link>
          .
        </p>
      )}
    </ProfileShell>
  );
}
