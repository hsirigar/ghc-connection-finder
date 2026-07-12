import { normalizeName } from "./fuzzy";

// Broad sector tags for known GHC exhibitors. The official exhibitor catalog
// currently publishes no sector/description data (empty until AnitaB fills
// profiles in), which left the company directory unfilterable. These are
// deliberately coarse, public-knowledge facts (Abbott = healthcare), applied
// by the sync ONLY when a company has no tags of its own - a claimed/enriched
// listing always wins, and future scraped descriptions take precedence too.

const SECTOR_MAP: Record<string, string[]> = {
  abbott: ["healthcare", "medical devices"],
  airbnb: ["consumer tech", "travel"],
  amazon: ["cloud", "e-commerce", "AI"],
  apple: ["consumer tech", "hardware", "software"],
  assetmark: ["fintech", "wealth management"],
  attentive: ["marketing tech", "SaaS", "AI"],
  audible: ["media", "consumer tech"],
  "bank of america": ["finance", "banking"],
  baseten: ["AI infrastructure", "machine learning"],
  bloomberg: ["fintech", "data", "media"],
  "capital one": ["finance", "banking", "fintech"],
  chubb: ["insurance", "finance"],
  citadel: ["finance", "quantitative trading"],
  "citadel citadel securities": ["finance", "quantitative trading"],
  cloudflare: ["cloud", "security", "networking"],
  crusoe: ["AI infrastructure", "cloud", "energy"],
  "cvs health": ["healthcare", "retail"],
  "dev technology group": ["government tech", "consulting"],
  dice: ["careers", "job platform"],
  dtcc: ["fintech", "financial infrastructure"],
  esri: ["geospatial", "mapping", "software"],
  ey: ["consulting", "professional services"],
  "five rings": ["finance", "quantitative trading"],
  "goldman sachs": ["finance", "banking"],
  grainger: ["industrial", "supply chain", "e-commerce"],
  infoblox: ["networking", "security"],
  intersystems: ["healthcare", "data platforms"],
  intuit: ["fintech", "software", "AI"],
  "jane street": ["finance", "quantitative trading"],
  "manulife john hancock": ["insurance", "finance"],
  mcdonalds: ["retail", "consumer"],
  microsoft: ["cloud", "software", "AI"],
  "microsoft global skilling": ["cloud", "software", "AI"],
  "microsoft talent acquisitions": ["cloud", "software", "AI"],
  "morgan stanley": ["finance", "banking"],
  "navy federal credit union": ["finance", "banking"],
  nintendo: ["gaming", "consumer tech"],
  "normal computing": ["AI", "hardware"],
  "northwestern medicine": ["healthcare"],
  nvidia: ["AI", "hardware", "GPUs"],
  "prudential financial": ["insurance", "finance"],
  reloshare: ["travel tech", "social impact"],
  "sf compute": ["AI infrastructure", "cloud"],
  siriusxm: ["media", "audio"],
  snap: ["consumer tech", "social media", "AR"],
  "tandem diabetes care": ["healthcare", "medical devices"],
  target: ["retail", "e-commerce"],
  "the d e shaw group": ["finance", "quantitative trading"],
  "the interaction company of california pokecom": ["AI", "consumer tech"],
  usaa: ["insurance", "finance", "banking"],
  vanguard: ["finance", "investing"],
  "wells fargo": ["finance", "banking"],
  "women in cybersecurity wicys": ["security", "community", "nonprofit"],
  workday: ["enterprise software", "SaaS", "HR tech"],
};

// Research institutions get a uniform tag set; matched by name pattern so new
// academic exhibitors are covered automatically.
const ACADEMIA_PATTERN =
  /university|college|school|institute of technology|georgia tech|mit\b|harvard|penn state|carnegie mellon|cs at|washu|lincoln lab|national laboratory|applied physics/i;

export function sectorTagsFor(companyName: string): string[] {
  const n = normalizeName(companyName);
  if (SECTOR_MAP[n]) return SECTOR_MAP[n];
  // Prefix/containment fallback for suffix variations ("Airbnb, Inc.").
  for (const [key, tags] of Object.entries(SECTOR_MAP)) {
    if (n.startsWith(key) || key.startsWith(n)) return tags;
  }
  if (ACADEMIA_PATTERN.test(companyName)) return ["academia", "research", "graduate programs"];
  return [];
}
