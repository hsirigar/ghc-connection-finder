import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { contactSearchBlob } from "@/lib/people";

// Natural-language search over the owner's OWN contacts/notes. At a user's
// scale (dozens of contacts) the whole corpus fits in one LLM call, which
// handles both topical ("healthcare AI") and status ("didn't follow up",
// "told me to apply in September") queries.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  const q = (url.searchParams.get("q") ?? "").trim();
  if (!token) return jsonError(401, "Invalid or missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me) return jsonError(401, "Invalid or missing token");
  if (!q) return NextResponse.json({ ids: [] });

  const contacts = await prisma.contact.findMany({
    where: { attendeeId: me.id },
    include: { interactions: true, followUps: true },
  });
  const { searchContacts } = await import("@/lib/relationshipAI");
  const ids = await searchContacts(
    q,
    contacts.map((c) => ({ id: c.id, blob: contactSearchBlob(c, c.interactions, c.followUps) }))
  );
  // Null = no AI available; signal that so the UI can fall back to plain filtering.
  if (ids === null) return NextResponse.json({ ids: [], aiUnavailable: true });
  return NextResponse.json({ ids });
}
