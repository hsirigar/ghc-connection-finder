import type { MetadataRoute } from "next";

// Sitemap for search engines: the public pages only. The speaker and company
// directory pages it used to list were unlinked with the rest of the GHC
// catalog (devlog Phase 45). Personal/tokened pages are excluded here AND
// disallowed in robots.txt.
export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.APP_BASE_URL ?? "https://ghcconnect.me").replace(/\/$/, "");
  return ["", "/card", "/about", "/login"].map((p) => ({
    url: `${base}${p}`,
    changeFrequency: "monthly" as const,
    priority: p === "" ? 1 : 0.7,
  }));
}
