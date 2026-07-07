// Next.js instrumentation hook: runs once when the server starts. Used to
// schedule the weekly GHC catalog sync (spec §8) without any external cron
// infrastructure — fine for a single long-running server (Render/Fly/VM).
// The check runs every 6h; runGhcSyncIfDue() only does work if the last sync
// is >7 days old, so restarts don't cause extra scrapes.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.DISABLE_SYNC_SCHEDULER === "1") return;

  const { runGhcSyncIfDue } = await import("./lib/sync");

  const tick = () => runGhcSyncIfDue().catch((e) => console.error("[sync] scheduler error:", e));
  // Delay the startup check so it never competes with dev-server boot.
  setTimeout(tick, 30_000);
  setInterval(tick, 6 * 60 * 60 * 1000);
}
