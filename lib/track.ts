import { prisma } from "./db";

// Product analytics, self-hosted in one table: no third-party trackers, no
// cookies, no PII (meta may carry internal ids only). Fire-and-forget so a
// metrics failure can never break a user action.
export function track(name: string, meta: Record<string, unknown> = {}): void {
  prisma.appEvent
    .create({ data: { name, meta: JSON.stringify(meta) } })
    .catch((e) => console.error("[track]", e instanceof Error ? e.message : e));
}
