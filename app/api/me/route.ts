import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";

// DELETE /api/me?token=<accessToken> — immediate self-deletion from the
// matches page. Possession of the access token (delivered via verified email)
// is the ownership proof, so no extra confirmation email is needed here.
export async function DELETE(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(400, "Missing token");

  const attendee = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!attendee) return jsonError(404, "Profile not found");

  await prisma.attendee.delete({ where: { id: attendee.id } });
  return NextResponse.json({ ok: true, message: "Your data has been deleted." });
}
