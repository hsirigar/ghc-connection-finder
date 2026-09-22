// Standalone entry point for the weekly GHC catalog sync (spec §8), for use
// from an external cron/scheduled job instead of the in-process scheduler:
//   npm run sync
// (Node 22+ runs TypeScript directly; .env is loaded via --env-file.)
import { runGhcSync } from "../lib/sync";

// Exit code is the alarm: the weekly GitHub Action emails on a red run, so an
// unsuccessful sync (fetch error, or a feed that came back empty/collapsed)
// must exit non-zero. It used to exit 0 on every outcome, which is how a dead
// catalog feed ran silently for weeks.
runGhcSync()
  .then((r) => {
    if (r.ok) {
      console.log(r.summary);
      process.exit(0);
    }
    console.error(r.summary);
    process.exit(1);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
