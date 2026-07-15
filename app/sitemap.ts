import type { MetadataRoute } from "next";
import { prisma } from "@/lib/db";
import { visibleCompanyWhere, visibleSpeakerWhere } from "@/lib/visibility";

export const dynamic = "force-dynamic";

// Sitemap for search engines: public pages plus every visible speaker and
// company detail page (long-tail searches like "<speaker name> GHC" are the
// most likely organic entry point). Personal/tokened pages are excluded here
// AND disallowed in robots.txt.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.APP_BASE_URL ?? "https://ghcconnect.me").replace(/\/$/, "");

  const staticPages = ["", "/attend", "/speak", "/company", "/event", "/about", "/login", "/directory/speakers", "/directory/companies"].map(
    (p) => ({
      url: `${base}${p}`,
      changeFrequency: "weekly" as const,
      priority: p === "" ? 1 : 0.7,
    })
  );

  const [speakers, companies] = await Promise.all([
    prisma.speaker.findMany({ where: visibleSpeakerWhere, select: { id: true } }),
    prisma.company.findMany({ where: visibleCompanyWhere, select: { id: true } }),
  ]);

  return [
    ...staticPages,
    ...speakers.map((s) => ({ url: `${base}/directory/speakers/${s.id}`, changeFrequency: "weekly" as const, priority: 0.5 })),
    ...companies.map((c) => ({ url: `${base}/directory/companies/${c.id}`, changeFrequency: "weekly" as const, priority: 0.5 })),
  ];
}
