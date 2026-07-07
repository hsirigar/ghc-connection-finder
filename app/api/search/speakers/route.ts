import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { fuzzySearch } from "@/lib/fuzzy";

// GET /api/search/speakers?q=... — fuzzy lookup for the "I'm speaking" flow
// (spec §2): search by name or session title. Includes unverified scraped/
// manual entries so speakers can find and claim their imported listing, but
// hides self-added entries that never verified (those aren't trustworthy yet).
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return NextResponse.json({ results: [] });

  const speakers = await prisma.speaker.findMany({
    where: {
      flagged: false,
      OR: [{ emailVerified: true }, { source: { in: ["scraped", "manual_entry"] } }],
    },
    include: { sessions: true },
  });

  const ranked = fuzzySearch(q, speakers, (sp) => [sp.name, ...sp.sessions.map((s) => s.sessionTitle)]).slice(0, 10);

  return NextResponse.json({
    results: ranked.map(({ item }) => ({
      id: item.id,
      name: item.name,
      title: item.title,
      company: item.company,
      sessionTitles: item.sessions.map((s) => s.sessionTitle),
      claimed: item.emailVerified,
    })),
  });
}
