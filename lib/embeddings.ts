// Embeddings run locally via transformers.js with all-MiniLM-L6-v2 (spec §9:
// don't default to a paid API). Rationale:
//  - $0 at any usage level; no API key, no rate limits, no vendor account.
//  - MiniLM-L6-v2 is the standard small sentence-embedding baseline; at
//    hundreds-to-low-thousands of short profiles it's more than adequate.
//  - The model (~25 MB quantized) downloads once on first use and is cached
//    on disk; embedding a profile takes a few ms afterwards.
// Alternatives considered: OpenAI text-embedding-3-small (~$0.02/1M tokens —
// cheap but needs an account + key), Cohere/Voyage free tiers (rate-limited,
// still need accounts). Local wins on simplicity and cost.

import type { FeatureExtractionPipeline } from "@huggingface/transformers";

const MODEL_ID = "Xenova/all-MiniLM-L6-v2";

// Singleton across hot reloads, same pattern as lib/db.ts.
const g = globalThis as unknown as { __embedPipe?: Promise<FeatureExtractionPipeline> };

async function getPipeline(): Promise<FeatureExtractionPipeline> {
  if (!g.__embedPipe) {
    g.__embedPipe = (async () => {
      const { pipeline } = await import("@huggingface/transformers");
      // q8 quantization: 4x smaller download, negligible quality loss for
      // short-text similarity at this scale.
      return pipeline("feature-extraction", MODEL_ID, { dtype: "q8" });
    })();
  }
  return g.__embedPipe;
}

/** Embed one text into a unit-normalized 384-dim vector. */
export async function embed(text: string): Promise<Float32Array> {
  const [v] = await embedBatch([text]);
  return v;
}

// Model calls are chunked so a large sync (catalog has ~800 speakers) keeps
// peak memory bounded.
const BATCH_CHUNK = 32;

/** Embed many texts, batched through the model. */
export async function embedBatch(texts: string[]): Promise<Float32Array[]> {
  if (texts.length === 0) return [];
  const pipe = await getPipeline();
  const result: Float32Array[] = [];
  for (let start = 0; start < texts.length; start += BATCH_CHUNK) {
    const chunk = texts.slice(start, start + BATCH_CHUNK).map((t) => (t.trim() ? t : "empty"));
    const out = await pipe(chunk, { pooling: "mean", normalize: true });
    const [n, dim] = out.dims as [number, number];
    const data = out.data as Float32Array;
    for (let i = 0; i < n; i++) result.push(new Float32Array(data.slice(i * dim, (i + 1) * dim)));
  }
  return result;
}

/** Cosine similarity; inputs are unit vectors so this is just a dot product. */
export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

/**
 * Map cosine similarity to a user-facing "match %" (spec §12). Cosine for
 * unrelated short texts under MiniLM sits around 0-0.2 and strong matches
 * around 0.5-0.8, so raw*100 is an honest, monotonic display value.
 */
export function toMatchPercent(cos: number): number {
  return Math.max(0, Math.min(100, Math.round(cos * 100)));
}

export function matchThresholdPercent(): number {
  const v = Number(process.env.MATCH_THRESHOLD_PERCENT);
  // 50 was tuned on the real GHC 26 catalog (777 speakers): it yields ~20-50
  // speaker matches and a handful of session/company matches for a typical
  // profile, vs. hundreds at 35.
  return Number.isFinite(v) && v > 0 ? v : 50;
}
