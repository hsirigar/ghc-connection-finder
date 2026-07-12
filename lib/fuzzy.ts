// Lightweight fuzzy matching for duplicate detection (spec §2): normalized
// string comparison + character-trigram similarity. At dozens-to-hundreds of
// rows a linear scan in JS is simpler and plenty fast - no DB extension or
// search library needed.

const COMPANY_SUFFIXES = /\b(inc|llc|ltd|corp|corporation|co|company|gmbh|plc)\b\.?/g;

export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip accents
    .replace(COMPANY_SUFFIXES, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function trigrams(s: string): Set<string> {
  const padded = `  ${s} `;
  const grams = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) grams.add(padded.slice(i, i + 3));
  return grams;
}

/** Jaccard similarity of character trigrams over normalized strings, in [0, 1]. */
export function trigramSimilarity(a: string, b: string): number {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ga = trigrams(na);
  const gb = trigrams(nb);
  let inter = 0;
  for (const g of ga) if (gb.has(g)) inter++;
  return inter / (ga.size + gb.size - inter);
}

export type FuzzyCandidate<T> = { item: T; score: number };

/** Rank items by best fuzzy score across the given text fields. */
export function fuzzySearch<T>(query: string, items: T[], fields: (item: T) => string[], minScore = 0.25): FuzzyCandidate<T>[] {
  const nq = normalizeName(query);
  if (!nq) return [];
  return items
    .map((item) => {
      let score = 0;
      for (const f of fields(item)) {
        const nf = normalizeName(f);
        if (!nf) continue;
        // Substring containment is a strong signal for short queries where
        // trigram overlap alone underrates matches like "goog" vs "google".
        const contains = nf.includes(nq) || nq.includes(nf) ? 0.8 : 0;
        score = Math.max(score, contains, trigramSimilarity(query, f));
      }
      return { item, score };
    })
    .filter((c) => c.score >= minScore)
    .sort((a, b) => b.score - a.score);
}

/** Threshold above which a new entry is flagged as a likely duplicate. */
export const LIKELY_DUPLICATE_SCORE = 0.55;
