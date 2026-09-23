import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import { itemVisibility, type CardVisibility, normalizeItemUrl, MAX_CARD_ITEMS } from "@/lib/cardPresets";
import { track } from "@/lib/track";

// The attendee's own QR intro card (token-authed).

async function attendeeFromToken(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return null;
  return prisma.attendee.findUnique({ where: { accessToken: token } });
}

export async function GET(req: Request) {
  const me = await attendeeFromToken(req);
  if (!me) return jsonError(401, "Invalid or missing token");
  // Open-count for the documents card. Read from the analytics table rather
  // than a counter column: it is already written on every view, and the owner
  // noticing an unexpected number is the only way a leaked link gets caught.
  const docsViews = await prisma.appEvent.count({
    where: { name: "docs_card_viewed", meta: { contains: `"${me.id}"` } },
  });
  const lastView = docsViews
    ? await prisma.appEvent.findFirst({
        where: { name: "docs_card_viewed", meta: { contains: `"${me.id}"` } },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      })
    : null;

  return NextResponse.json({
    slug: me.cardSlug,
    docsSlug: me.docsCardSlug,
    name: me.name,
    linkedinUrl: me.linkedinUrl,
    photoFileId: me.photoFileId,
    photoInDirectory: me.photoInDirectory,
    items: JSON.parse(me.cardItems),
    docsViews,
    docsLastViewed: lastView ? lastView.createdAt.toISOString().slice(0, 10) : null,
  });
}

const itemSchema = z.object({
  id: z.string().max(40),
  kind: z.string().max(20),
  title: z.string().trim().min(1).max(40),
  url: z.string().max(500).optional(),
  fileId: z.string().max(40).optional(),
  // "unlock" is the retired name for "docs"; accepted so a stale client
  // tab cannot fail to save, normalized immediately below.
  visibility: z.enum(["public", "docs", "private", "unlock"]).optional(),
});

export async function PUT(req: Request) {
  const me = await attendeeFromToken(req);
  if (!me) return jsonError(401, "Invalid or missing token");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = z.object({ items: z.array(itemSchema).max(MAX_CARD_ITEMS) }).safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));

  // Server-side validation: links must normalize to safe schemes, and any
  // referenced document must actually belong to this attendee.
  const myFiles = new Set((await prisma.storedFile.findMany({ where: { attendeeId: me.id }, select: { id: true } })).map((f) => f.id));
  const clean = [];
  for (const item of parsed.data.items) {
    // Visibility is stored explicitly on every item; itemVisibility() supplies
    // the default (documents "docs", links "public") for anything older.
    // Normalize the retired "unlock" value on the way in so it never gets
    // written back to the column again.
    const stated: CardVisibility | undefined = item.visibility === "unlock" ? "docs" : item.visibility;
    const visibility = stated ?? itemVisibility({ kind: item.kind, visibility: stated });
    if (item.kind === "document") {
      if (!item.fileId || !myFiles.has(item.fileId)) return jsonError(400, `Document "${item.title}" has no valid file`);
      clean.push({ id: item.id, kind: "document", title: item.title, fileId: item.fileId, visibility });
    } else {
      const url = normalizeItemUrl(item.kind, item.url ?? "");
      if (!url) return jsonError(400, `"${item.title}" needs a valid link`);
      clean.push({ id: item.id, kind: item.kind, title: item.title, url, visibility });
    }
  }

  await prisma.attendee.update({ where: { id: me.id }, data: { cardItems: JSON.stringify(clean) } });
  track("card_updated", { items: clean.length });
  return NextResponse.json({ ok: true, items: clean });
}
