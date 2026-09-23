import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, zodMessage } from "@/lib/api";
import { prepForContact, type PrepHistoryItem } from "@/lib/relationshipAI";
import { track } from "@/lib/track";

// Prep talking points from background the owner SUPPLIES (pasted, or text
// extracted from a LinkedIn PDF they exported themselves, never scraped — see
// MEMORY-LAYER-SPEC.md §2) *and* from the conversations already recorded with
// this person.
//
// bio is optional: once you have met someone, the history alone is enough to
// prepare for the next conversation, and requiring a bio would have made the
// button dead for exactly the people you know best. A bio in the body is
// saved; an absent one falls back to whatever is already stored.
const schema = z.object({ bio: z.string().trim().max(100000).optional() });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return jsonError(401, "Invalid or missing token");
  const me = await prisma.attendee.findUnique({ where: { accessToken: token } });
  if (!me) return jsonError(401, "Invalid or missing token");
  const contact = await prisma.contact.findFirst({ where: { id, attendeeId: me.id } });
  if (!contact) return jsonError(404, "Not found");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));

  const bio = parsed.data.bio ?? contact.bio ?? "";
  if (parsed.data.bio !== undefined && parsed.data.bio !== contact.bio) {
    await prisma.contact.update({ where: { id }, data: { bio: parsed.data.bio } });
  }

  const interactions = await prisma.interaction.findMany({
    where: { contactId: id },
    orderBy: { createdAt: "asc" },
    // Oldest first so the model reads the relationship in order. Capped: a
    // very chatty contact should not push the goals out of the context.
    take: 40,
  });

  const history: PrepHistoryItem[] = interactions.map((i) => {
    // Prefer the AI summary when the note was structured; it is denser than
    // the raw dictation and carries the commitments explicitly.
    let text = i.rawText;
    try {
      if (i.structured) {
        const st = JSON.parse(i.structured) as { summary?: string; commitments?: string[] };
        const commitments = st.commitments?.length ? ` Commitments: ${st.commitments.join("; ")}.` : "";
        if (st.summary) text = `${st.summary}${commitments}`;
      }
    } catch {
      // Malformed structured JSON just means we fall back to the raw note.
    }
    return { kind: i.kind, text, at: i.createdAt };
  });

  if (!bio && history.length === 0) {
    return jsonError(400, "Add a bio or a note about this person first, then I'll have something to work from.");
  }

  const points = await prepForContact(me, contact.name, bio, history);
  if (!points)
    return jsonError(502, "The AI service didn't respond. Your notes are saved; please try again in a moment.");
  track("prep_generated", {});
  return NextResponse.json({ ok: true, points, usedHistory: history.length });
}
