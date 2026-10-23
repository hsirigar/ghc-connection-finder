import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import { cosine } from "@/lib/embeddings";
import { refreshContactEmbedding, ROLE_OPTIONS } from "@/lib/people";
import { bytesToEmbedding } from "@/lib/serialize";
import { track } from "@/lib/track";

// The owner's private people list + follow-up hub. Auth = access token; every
// query is scoped to the owner, so nobody can read another person's contacts.

async function owner(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return null;
  return prisma.attendee.findUnique({ where: { accessToken: token } });
}

// GET /api/people?token= -> contacts (with open-followup + interaction counts),
// prioritized follow-up list, and a per-event role breakdown.
export async function GET(req: Request) {
  const me = await owner(req);
  if (!me) return jsonError(401, "Invalid or missing token");

  const contacts = await prisma.contact.findMany({
    where: { attendeeId: me.id },
    include: { interactions: { orderBy: { createdAt: "desc" } }, followUps: true },
    orderBy: { updatedAt: "desc" },
  });

  const myVec = bytesToEmbedding(me.embedding);
  const now = Date.now();
  // Priority = goal-match (owner·contact) + recency + has-open-commitment.
  const scoreContact = (c: (typeof contacts)[number]) => {
    const cv = bytesToEmbedding(c.embedding);
    const goalMatch = myVec && cv ? Math.max(0, cosine(myVec, cv)) : 0;
    const ageDays = (now - c.updatedAt.getTime()) / 86_400_000;
    const recency = Math.max(0, 1 - ageDays / 30);
    const hasOpen = c.followUps.some((f) => f.status === "open") ? 1 : 0;
    return 0.5 * goalMatch + 0.3 * recency + 0.2 * hasOpen;
  };

  const list = contacts.map((c) => ({
    id: c.id,
    name: c.name,
    company: c.company,
    roleLabel: c.roleLabel,
    eventName: c.eventName,
    interactionCount: c.interactions.length,
    openFollowUps: c.followUps.filter((f) => f.status === "open").length,
    lastNote: c.interactions[0]?.rawText.slice(0, 100) ?? "",
    priority: scoreContact(c),
  }));
  list.sort((a, b) => b.priority - a.priority);

  const openFollowUps = await prisma.followUp.findMany({
    where: { attendeeId: me.id, status: "open" },
    include: { contact: { select: { name: true } } },
    orderBy: [{ dueAt: "asc" }, { createdAt: "asc" }],
  });

  // Per-event role breakdown for the summary.
  const byEvent: Record<string, Record<string, number>> = {};
  for (const c of contacts) {
    const ev = (byEvent[c.eventName] ??= {});
    const role = c.roleLabel || "other";
    ev[role] = (ev[role] ?? 0) + 1;
  }

  return NextResponse.json({
    profileComplete: Boolean(myVec),
    contacts: list,
    followUps: openFollowUps.map((f) => ({
      id: f.id,
      contactId: f.contactId,
      contactName: f.contact.name,
      reason: f.reason,
      channel: f.channel,
      draftMessage: f.draftMessage,
      dueAt: f.dueAt,
    })),
    eventBreakdown: byEvent,
    // Events you have contacts from, most recently active first (contacts
    // are already in updatedAt order). Drives the debrief picker and the
    // event suggestions on the add form.
    events: [...new Set(contacts.map((c) => c.eventName).filter(Boolean))],
  });
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  company: z.string().trim().max(120).optional(),
  roleLabel: z.enum(ROLE_OPTIONS).optional(),
  linkedinUrl: z.string().trim().max(300).optional(),
  eventName: z.string().trim().max(80).optional(),
  // Optional graph links when added from a match/scanned card.
  linkedAttendeeId: z.string().optional(),
  linkedSpeakerId: z.string().optional(),
  linkedCompanyId: z.string().optional(),
});

// POST /api/people -> create a contact.
export async function POST(req: Request) {
  const me = await owner(req);
  if (!me) return jsonError(401, "Invalid or missing token");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));
  const d = parsed.data;

  // "Met" taps from a card/profile can fire twice; dedupe on the graph link
  // so the user lands on their existing contact instead of a duplicate.
  if (d.linkedAttendeeId || d.linkedSpeakerId) {
    const existing = await prisma.contact.findFirst({
      where: {
        attendeeId: me.id,
        ...(d.linkedAttendeeId ? { linkedAttendeeId: d.linkedAttendeeId } : { linkedSpeakerId: d.linkedSpeakerId }),
      },
    });
    if (existing) return NextResponse.json({ ok: true, id: existing.id, existing: true });
  }

  const contact = await prisma.contact.create({
    data: {
      attendeeId: me.id,
      name: d.name,
      company: d.company ?? null,
      roleLabel: d.roleLabel ?? null,
      linkedinUrl: d.linkedinUrl ?? null,
      // Empty means "not at a particular event". Always written explicitly:
      // the column's database default is still the old "GHC 26".
      eventName: d.eventName ?? "",
      linkedAttendeeId: d.linkedAttendeeId ?? null,
      linkedSpeakerId: d.linkedSpeakerId ?? null,
      linkedCompanyId: d.linkedCompanyId ?? null,
    },
  });
  await refreshContactEmbedding(contact.id).catch(() => {});
  track("contact_added", {});
  return NextResponse.json({ ok: true, id: contact.id });
}
