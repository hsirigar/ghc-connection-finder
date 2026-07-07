import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { fuzzySearch } from "@/lib/fuzzy";

// GET /api/search/companies?q=... — fuzzy lookup for the recruiting flow
// (spec §2): normalized matching so "google llc" finds "Google".
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return NextResponse.json({ results: [] });

  const companies = await prisma.company.findMany({
    // Includes scraped exhibitor entries so recruiters can find and claim them.
    where: { flagged: false, OR: [{ emailVerified: true }, { source: "scraped" }, { source: "manual_entry" }] },
  });

  const ranked = fuzzySearch(q, companies, (c) => [c.name]).slice(0, 10);

  return NextResponse.json({
    results: ranked.map(({ item }) => ({
      id: item.id,
      name: item.name,
      website: item.companyWebsite,
      boothLocation: item.boothLocation,
      claimed: item.emailVerified,
    })),
  });
}
