import { prisma } from "@/lib/db";
import { publicCompany } from "@/lib/publicShape";
import { visibleCompanyWhere } from "@/lib/visibility";
import { FilterableDirectory, type DirectoryCard } from "@/components/FilterableDirectory";

export const dynamic = "force-dynamic";

export default async function CompaniesDirectory() {
  const companies = await prisma.company.findMany({ where: visibleCompanyWhere, orderBy: { name: "asc" } });

  const cards: DirectoryCard[] = companies.map((raw) => {
    const c = publicCompany(raw);
    return {
      id: c.id,
      href: `/directory/companies/${c.id}`,
      title: c.name,
      subtitle: [c.boothLocation && `Booth: ${c.boothLocation}`, c.seniorityLevels.map((l) => l.replace(/_/g, " ")).join(", ")]
        .filter(Boolean)
        .join(" · "),
      body: [c.rolesHiring.length > 0 ? `Hiring: ${c.rolesHiring.join(", ")}` : "", c.prepNotes ?? ""].filter(Boolean).join(" — "),
      tags: [...new Set([...c.focusAreas, ...c.skillsSought])],
      // Scraped exhibitor entries may lack links until claimed.
      links: [
        { label: "Website", href: c.companyWebsite },
        { label: "LinkedIn", href: c.companyLinkedin },
      ].filter((l) => l.href),
    };
  });

  return (
    <div className="space-y-4">
      <p className="text-xs text-stone-500">
        Everyone exhibiting or sponsoring at GHC 26, from the official exhibitor list. Companies with confirmed open
        roles show them here and become matchable; the rest are booth-visit candidates until they claim their listing.
      </p>
      <FilterableDirectory cards={cards} searchPlaceholder="Search companies, roles, skills…" />
    </div>
  );
}
