import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import { track } from "@/lib/track";

// Update a follow-up's status (done / snoozed / reopened). Owner-scoped via
// attendeeId on the row.
const schema = z.object({ id: z.string(), status: z.enum(["open", "done", "snoozed"]) });

export async function PATCH(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me) return jsonError(401, "Invalid or missing token");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));

  const { count } = await prisma.followUp.updateMany({
    where: { id: parsed.data.id, attendeeId: me.id },
    data: { status: parsed.data.status },
  });
  if (count === 0) return jsonError(404, "Not found");
  if (parsed.data.status === "done") track("followup_done", {});
  return NextResponse.json({ ok: true });
}
