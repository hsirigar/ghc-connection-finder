import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import { track } from "@/lib/track";

// Personal planner CRUD. Auth = the attendee's access token; every query is
// scoped to that attendee, so nobody can read or touch another plan.

async function attendeeFromToken(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return null;
  return prisma.attendee.findUnique({ where: { accessToken: token } });
}

export async function GET(req: Request) {
  const me = await attendeeFromToken(req);
  if (!me) return jsonError(401, "Invalid or missing token");
  const items = await prisma.planItem.findMany({ where: { attendeeId: me.id }, orderBy: { createdAt: "asc" } });

  // Enrich session items with their current schedule (times firm up as the
  // event approaches, so this must come live from the catalog, not the
  // snapshot taken when the item was added).
  const sessionIds = items.filter((i) => i.entityType === "session" && i.entityId).map((i) => i.entityId!);
  const sessions = await prisma.session.findMany({ where: { id: { in: sessionIds } } });
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const enriched = items.map((i) => {
    const s = i.entityType === "session" && i.entityId ? byId.get(i.entityId) : undefined;
    return { ...i, sessionTime: s?.sessionTime ?? null, sessionLocation: s?.sessionLocation ?? null };
  });
  return NextResponse.json({ items: enriched });
}

const addSchema = z.object({
  entityType: z.enum(["session", "speaker", "company", "attendee", "custom"]),
  entityId: z.string().optional(),
  title: z.string().trim().max(200).optional(),
});

export async function POST(req: Request) {
  const me = await attendeeFromToken(req);
  if (!me) return jsonError(401, "Invalid or missing token");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = addSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));
  const { entityType, entityId, title } = parsed.data;

  // Resolve a display snapshot server-side so the client can't spoof titles
  // for real entities.
  let snapTitle = title ?? "";
  let subtitle = "";
  if (entityType === "session" && entityId) {
    const s = await prisma.session.findUnique({ where: { id: entityId }, include: { speaker: true } });
    if (!s) return jsonError(404, "Session not found");
    snapTitle = s.sessionTitle;
    subtitle = [s.sessionType, s.speaker.name, s.sessionTime, s.sessionLocation].filter(Boolean).join(" · ");
  } else if (entityType === "speaker" && entityId) {
    const s = await prisma.speaker.findUnique({ where: { id: entityId } });
    if (!s) return jsonError(404, "Speaker not found");
    snapTitle = s.name;
    subtitle = [s.title, s.company].filter(Boolean).join(", ");
  } else if (entityType === "company" && entityId) {
    const c = await prisma.company.findUnique({ where: { id: entityId } });
    if (!c) return jsonError(404, "Company not found");
    snapTitle = c.name;
    subtitle = c.boothLocation ? `Booth: ${c.boothLocation}` : "";
  } else if (entityType === "attendee" && entityId) {
    const a = await prisma.attendee.findUnique({ where: { id: entityId } });
    if (!a || !a.contactVisible || !a.emailVerified) return jsonError(404, "Attendee not found");
    snapTitle = a.name;
    subtitle = a.roleType?.replace(/_/g, " ") ?? "";
  } else if (entityType === "custom") {
    if (!snapTitle) return jsonError(400, "Custom items need a title");
  } else {
    return jsonError(400, "entityId required");
  }

  const item = await prisma.planItem.upsert({
    where: {
      attendeeId_entityType_entityId: { attendeeId: me.id, entityType, entityId: entityId ?? `custom-${Date.now()}` },
    },
    create: { attendeeId: me.id, entityType, entityId: entityId ?? `custom-${Date.now()}`, title: snapTitle, subtitle },
    update: {}, // adding twice is a no-op
  });
  track("plan_item_added", { entityType });
  return NextResponse.json({ ok: true, item });
}

const patchSchema = z.object({
  id: z.string(),
  status: z.enum(["planned", "done"]).optional(),
  talkingPoints: z.string().max(2000).optional(),
  notes: z.string().max(4000).optional(),
});

export async function PATCH(req: Request) {
  const me = await attendeeFromToken(req);
  if (!me) return jsonError(401, "Invalid or missing token");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));
  const { id, ...updates } = parsed.data;

  const { count } = await prisma.planItem.updateMany({ where: { id, attendeeId: me.id }, data: updates });
  if (count === 0) return jsonError(404, "Item not found");
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const me = await attendeeFromToken(req);
  if (!me) return jsonError(401, "Invalid or missing token");
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return jsonError(400, "Missing id");
  const { count } = await prisma.planItem.deleteMany({ where: { id, attendeeId: me.id } });
  if (count === 0) return jsonError(404, "Item not found");
  return NextResponse.json({ ok: true });
}
