// A tiny in-process TTL memo, used to keep monitoring endpoints from querying
// Postgres on every request.
//
// Why this exists: the database is Neon, which suspends its compute after
// about five minutes without query activity and bills only for the time it is
// awake. In September 2026 UptimeRobot polled /api/health every 5 minutes (7
// queries a call) and Grafana scraped /api/metrics (11 queries a call), both
// more often than that suspend window, so the compute never slept once in
// sixteen days and burned the whole monthly allowance. The monitoring built to
// prove the site was up is what took it down.
//
// Caching here means a scraper can poll as often as it likes without holding
// the database open: the first call in a TTL window pays for a query, the rest
// are free. Deliberately per-process and in-memory. There is one server, the
// numbers are approximate by nature, and a cache that survives restarts would
// be another thing to operate.

type Entry<T> = { value: T; expires: number };

const store = new Map<string, Entry<unknown>>();

/**
 * Run `fetcher` at most once per `ttlMs` for a given `key`.
 *
 * Only successes are cached. The two cases are not symmetric: a healthy result
 * is exactly what costs compute time and is worth holding, while a failed call
 * against a suspended or unreachable database bills nothing to retry. Caching
 * failures would buy no savings and would delay noticing the database came
 * back, so a failure propagates and the next call tries again.
 */
export async function cached<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>
): Promise<{ value: T; fresh: boolean; ageMs: number }> {
  const now = Date.now();
  const hit = store.get(key) as Entry<T> | undefined;
  if (hit && hit.expires > now) {
    return { value: hit.value, fresh: false, ageMs: ttlMs - (hit.expires - now) };
  }
  const value = await fetcher();
  store.set(key, { value, expires: now + ttlMs });
  return { value, fresh: true, ageMs: 0 };
}

/** Test/ops escape hatch: drop everything so the next call re-queries. */
export function clearCache(): void {
  store.clear();
}
