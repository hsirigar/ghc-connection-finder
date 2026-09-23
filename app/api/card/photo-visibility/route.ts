import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";

// Whether this attendee's photo appears beside their name in the directory
// and in other people's match results.
//
// Separate from having a photo at all: the photo exists for the QR card,
// which is handed to one person at a time. This flag is the decision to show
// the same face to every verified attendee, so it defaults to off and is only
// ever set by the owner choosing it.
const schema = z.object({ photoInDirectory: z.boolean() });

export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token }, select: { id: true } });
  if (!me) return jsonError(401, "Invalid or missing token");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, "Invalid request");

  await prisma.attendee.update({
    where: { id: me.id },
    data: { photoInDirectory: parsed.data.photoInDirectory },
  });
  return NextResponse.json({ ok: true, photoInDirectory: parsed.data.photoInDirectory });
}
