import { prisma } from "./db";
import { baseUrl } from "./verification";

// Monthly follow-up reminders.
//
// The premise of the memory layer is that the value of a conference contact
// decays: a note written in October is worth acting on in November and nearly
// worthless by February. A reminder is the only thing that closes that loop,
// because nobody opens a networking tool unprompted.
//
// Two rules shape everything here:
//   1. Never send an empty reminder. "You have 0 follow-ups" is how you teach
//      someone to filter your domain, and it costs a send against the free
//      Resend quota to do it.
//   2. Lead with what the user already wrote. The AI has usually drafted a
//      follow-up message at note time; repeating it in the email means the
//      action is one copy-paste away rather than a trip back into the app.

// A contact with no interaction in this long is "going cold". Chosen to be
// longer than the reminder interval so the same contact does not appear in
// two consecutive monthly emails without anything having changed.
const STALE_DAYS = 45;
const MAX_LISTED = 5;

export type ReminderContact = { name: string; company: string | null; lastSeenDays: number };
export type ReminderFollowUp = { contactName: string; reason: string; draftMessage: string; overdueDays: number | null };

export type Reminder = {
  attendeeId: string;
  email: string;
  name: string;
  accessToken: string;
  openFollowUps: ReminderFollowUp[];
  staleContacts: ReminderContact[];
  totalContacts: number;
};

function daysSince(d: Date): number {
  return Math.floor((Date.now() - d.getTime()) / 86_400_000);
}

/**
 * Everyone who should get a reminder right now, with its contents.
 *
 * Returns only attendees who have something worth saying: an open follow-up,
 * or a contact going quiet. Opted-out and unverified attendees never appear.
 */
export async function buildReminders(now = new Date()): Promise<Reminder[]> {
  const attendees = await prisma.attendee.findMany({
    where: { emailVerified: true, remindersOptOut: false },
    select: {
      id: true,
      name: true,
      realEmail: true,
      accessToken: true,
      contacts: {
        select: {
          id: true,
          name: true,
          company: true,
          createdAt: true,
          interactions: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
        },
      },
      followUps: {
        where: { status: "open" },
        select: { reason: true, draftMessage: true, dueAt: true, contact: { select: { name: true } } },
        orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  const out: Reminder[] = [];
  for (const a of attendees) {
    if (a.contacts.length === 0) continue;

    const openFollowUps: ReminderFollowUp[] = a.followUps.slice(0, MAX_LISTED).map((f) => ({
      contactName: f.contact.name,
      reason: f.reason,
      draftMessage: f.draftMessage,
      overdueDays: f.dueAt && f.dueAt < now ? daysSince(f.dueAt) : null,
    }));

    // A person already listed under an open follow-up must not also show up
    // as "going quiet": naming them twice in one short email reads as a bug
    // and pads a message whose whole value is being scannable.
    const namedInFollowUps = new Set(openFollowUps.map((f) => f.contactName));

    const staleContacts: ReminderContact[] = a.contacts
      .filter((c) => !namedInFollowUps.has(c.name))
      .map((c) => {
        // No interaction at all counts from when the contact was added: a
        // person you saved and never wrote a word about is the most likely
        // one to be forgotten entirely.
        const last = c.interactions[0]?.createdAt ?? c.createdAt;
        return { name: c.name, company: c.company, lastSeenDays: daysSince(last) };
      })
      .filter((c) => c.lastSeenDays >= STALE_DAYS)
      .sort((x, y) => y.lastSeenDays - x.lastSeenDays)
      .slice(0, MAX_LISTED);

    if (openFollowUps.length === 0 && staleContacts.length === 0) continue;

    out.push({
      attendeeId: a.id,
      email: a.realEmail,
      name: a.name,
      accessToken: a.accessToken,
      openFollowUps,
      staleContacts,
      totalContacts: a.contacts.length,
    });
  }
  return out;
}

export function peopleUrl(accessToken: string): string {
  return `${baseUrl()}/people/${accessToken}`;
}

export function unsubscribeUrl(accessToken: string): string {
  return `${baseUrl()}/unsubscribe/${accessToken}`;
}

/**
 * Has this attendee already been sent a reminder in this calendar month?
 *
 * The workflow can be re-run by hand, and a retried GitHub Actions job must
 * not mail everyone twice. Keyed on the month rather than the exact run, so
 * the early-November pair (3rd and 13th) needs its own key: the caller passes
 * a `runKey`.
 */
export async function alreadySent(attendeeId: string, runKey: string): Promise<boolean> {
  const hit = await prisma.appEvent.findFirst({
    where: {
      name: "reminder_sent",
      AND: [{ meta: { contains: `"${attendeeId}"` } }, { meta: { contains: `"${runKey}"` } }],
    },
    select: { id: true },
  });
  return hit !== null;
}
