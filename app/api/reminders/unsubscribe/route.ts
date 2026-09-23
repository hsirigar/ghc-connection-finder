import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { track } from "@/lib/track";

// Opt out of follow-up reminder emails.
//
// POST, not GET, on purpose. Mail clients and security scanners routinely
// fetch every link in a message to preview or check it; a GET that changes
// state would unsubscribe people who never clicked anything. The emailed
// link therefore opens a page with a button, and this is what the button
// calls.
const schema = z.object({ token: z.string().min(1).max(200), optOut: z.boolean().optional() });

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, "Invalid request");

  const attendee = await prisma.attendee.findUnique({ where: { accessToken: parsed.data.token } });
  if (!attendee) return jsonError(404, "This link is no longer valid.");

  const optOut = parsed.data.optOut ?? true;
  await prisma.attendee.update({ where: { id: attendee.id }, data: { remindersOptOut: optOut } });
  track(optOut ? "reminders_opt_out" : "reminders_opt_in", { attendeeId: attendee.id });
  return NextResponse.json({ ok: true, optOut });
}
