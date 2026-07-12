import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { publicAttendee } from "@/lib/publicShape";
import { visibleAttendeeWhere } from "@/lib/visibility";

// The attendee directory requires being a verified attendee yourself (access
// token). Speakers/sessions/companies stay public; the people list does not.
// GET /api/directory/attendees?token=          -> list
// GET /api/directory/attendees?token=&id=<id>  -> one profile
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  if (!token) return jsonError(401, "Sign up as an attendee to browse attendees");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me || !me.emailVerified) return jsonError(401, "Sign up as an attendee to browse attendees");

  const id = url.searchParams.get("id");
  if (id) {
    const a = await prisma.attendee.findFirst({ where: { id, ...visibleAttendeeWhere } });
    if (!a) return jsonError(404, "Not found");
    return NextResponse.json({ attendee: publicAttendee(a) });
  }

  const attendees = await prisma.attendee.findMany({ where: visibleAttendeeWhere, orderBy: { name: "asc" } });
  return NextResponse.json({ attendees: attendees.map(publicAttendee) });
}
