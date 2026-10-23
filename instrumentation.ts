// Next.js instrumentation hook: runs once when the server starts. It used to
// schedule the weekly GHC catalog sync (lib/sync.ts). GHC 26 was cancelled and
// the app is no longer tied to one event's program, so nothing is scheduled;
// the sync code is kept, unlinked, as the template for a future per-event
// catalog adapter. Re-add the scheduler here if one ships.
export async function register() {}
