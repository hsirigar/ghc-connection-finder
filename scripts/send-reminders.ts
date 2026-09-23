import { prisma } from "../lib/db";
import { reminderEmail, sendEmail } from "../lib/email";
import { alreadySent, buildReminders, peopleUrl, unsubscribeUrl } from "../lib/reminders";
import { track } from "../lib/track";

// Follow-up reminder sender. Run from GitHub Actions, not in-process: the
// Render instance sleeps, so an in-app scheduler cannot be trusted to fire
// (the same reason the catalog sync lives in Actions).
//
//   npm run reminders -- --dry-run     print what would be sent, send nothing
//   npm run reminders                  send
//
// Free-tier shape: Resend allows 100 emails/day and 3,000/month, so the daily
// cap binds long before the monthly one. Under 100 recipients this sends in
// one pass; beyond that MAX_PER_RUN stops it short rather than letting half
// the batch fail, and the rest go on the next run.
const MAX_PER_RUN = 90;

function runKey(now: Date): string {
  // One key per calendar month, except in November, when there are two sends
  // (the 3rd and the 13th) and each needs to be allowed through separately.
  const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  if (now.getUTCMonth() === 10) return `${ym}-d${now.getUTCDate() <= 7 ? "03" : "13"}`;
  return ym;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const now = new Date();
  const key = runKey(now);

  const reminders = await buildReminders(now);
  console.log(`[reminders] run key ${key}: ${reminders.length} attendee(s) have something worth sending`);

  let sent = 0;
  let skipped = 0;
  for (const r of reminders) {
    if (sent >= MAX_PER_RUN) {
      console.log(`[reminders] stopping at ${MAX_PER_RUN} to stay inside the daily quota; the rest go next run`);
      break;
    }
    if (await alreadySent(r.attendeeId, key)) {
      skipped++;
      continue;
    }

    const payload = {
      name: r.name,
      peopleUrl: peopleUrl(r.accessToken),
      unsubscribeUrl: unsubscribeUrl(r.accessToken),
      openFollowUps: r.openFollowUps,
      staleContacts: r.staleContacts,
    };

    if (dryRun) {
      // Never log the address: same rule as the rest of the app.
      console.log(
        `[reminders] WOULD SEND to attendee ${r.attendeeId}: ` +
          `${r.openFollowUps.length} open follow-up(s), ${r.staleContacts.length} going quiet, ` +
          `${r.totalContacts} contact(s) total`
      );
      sent++;
      continue;
    }

    const { delivered } = await sendEmail({ to: r.email, ...reminderEmail(payload) });
    if (delivered) {
      track("reminder_sent", { attendeeId: r.attendeeId, runKey: key });
      sent++;
    } else {
      console.error(`[reminders] delivery failed for attendee ${r.attendeeId}`);
    }
  }

  console.log(`[reminders] ${dryRun ? "would send" : "sent"} ${sent}, skipped ${skipped} already sent for ${key}`);
  // track() is fire-and-forget; give the writes a moment before the process
  // exits or the last few reminder_sent rows never land, and a re-run would
  // mail those people twice.
  await new Promise((r) => setTimeout(r, 1500));
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error("[reminders] fatal:", e instanceof Error ? e.message : e);
  await prisma.$disconnect();
  process.exit(1);
});
