import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, requireAdmin } from "@/lib/api";
import { recomputeAllMatches } from "@/lib/matching";
import { runGhcSync } from "@/lib/sync";

const schema = z.object({
  action: z.enum(["flag", "unflag", "delete", "verify", "approve", "recompute_matches", "run_sync"]),
  entityType: z.enum(["attendee", "speaker", "company"]).optional(),
  entityId: z.string().optional(),
});

// POST /api/admin/actions - moderation controls behind ADMIN_TOKEN (spec §6).
export async function POST(req: Request) {
  if (!requireAdmin(req)) return jsonError(401, "Unauthorized");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return jsonError(400, "Invalid action");
  const { action, entityType, entityId } = parsed.data;

  if (action === "recompute_matches") {
    const n = await recomputeAllMatches();
    return NextResponse.json({ ok: true, message: `Recomputed matches for ${n} attendees.` });
  }
  if (action === "run_sync") {
    const result = await runGhcSync();
    return NextResponse.json({ ok: true, message: result.summary });
  }

  if (!entityType || !entityId) return jsonError(400, "entityType and entityId required");
  const table =
    entityType === "attendee" ? prisma.attendee : entityType === "speaker" ? prisma.speaker : prisma.company;
  // Prisma delegates don't share a common generic type; the runtime shape is identical.
  const t = table as unknown as {
    update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
    delete: (args: { where: { id: string } }) => Promise<unknown>;
  };

  try {
    if (action === "flag") await t.update({ where: { id: entityId }, data: { flagged: true } });
    if (action === "unflag") await t.update({ where: { id: entityId }, data: { flagged: false } });
    if (action === "verify") await t.update({ where: { id: entityId }, data: { emailVerified: true } });
    // Identity approval is a speaker concept (see prisma schema comment).
    // Approving also releases any claim-edited LinkedIn held in pending.
    if (action === "approve") {
      if (entityType !== "speaker") return jsonError(400, "approve applies to speakers");
      const sp = await prisma.speaker.findUniqueOrThrow({ where: { id: entityId } });
      await prisma.speaker.update({
        where: { id: entityId },
        data: {
          approved: true,
          ...(sp.pendingLinkedin ? { linkedinUrl: sp.pendingLinkedin, pendingLinkedin: null } : {}),
        },
      });
    }
    if (action === "delete") await t.delete({ where: { id: entityId } });
  } catch {
    return jsonError(404, "Entity not found");
  }
  return NextResponse.json({ ok: true, message: `${action} applied.` });
}
