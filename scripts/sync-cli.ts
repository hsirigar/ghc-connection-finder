// Standalone entry point for the weekly GHC catalog sync (spec §8), for use
// from an external cron/scheduled job instead of the in-process scheduler:
//   npm run sync
// (Node 22+ runs TypeScript directly; .env is loaded via --env-file.)
import { runGhcSync } from "../lib/sync";

runGhcSync()
  .then((r) => {
    console.log(r.summary);
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
