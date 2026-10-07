import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonError, requireAdmin } from "@/lib/api";
import { recomputeAllMatches } from "@/lib/matching";
import { runGhcSync } from "@/lib/sync";
import { sendEmail, speakerApprovedEmail } from "@/lib/email";
import { baseUrl } from "@/lib/verification";

const schema = z.object({
  action: z.enum(["flag", "unflag", "delete", "verify", "approve", "set_linkedin", "recompute_matches", "run_sync"]),
  entityType: z.enum(["attendee", "speaker", "company"]).optional(),
  entityId: z.string().optional(),
  value: z.string().max(300).optional(),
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
  const { action, entityType, entityId, value } = parsed.data;

  if (action === "recompute_matches") {
    const n = await recomputeAllMatches();
    return NextResponse.json({ ok: true, message: `Recomputed matches for ${n} attendees.` });
  }
  if (action === "run_sync") {
    const result = await runGhcSync();
    // ok reflects the sync outcome, not merely that the request was handled.
    return NextResponse.json({ ok: result.ok, message: result.summary });
  }

  if (!entityType || !entityId) return jsonError(400, "entityType and entityId required");
  const table =
    entityType === "attendee" ? prisma.attendee : entityType === "speaker" ? prisma.speaker : prisma.company;
  // Prisma delegates don't share a common generic type; the runtime shape is identical.
  const t = table as unknown as {
    update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
    delete: (args: { where: { id: string } }) => Promise<unknown>;
  };

  let note = "";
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
          // A claimed headshot goes live on the same approval as the rest of
          // the claim, never before: the moderator is already looking at this
          // person's identity, and a photo is part of that.
          ...(sp.pendingPhotoFileId ? { photoFileId: sp.pendingPhotoFileId, pendingPhotoFileId: null } : {}),
        },
      });
      // Tell the speaker, but only on the first approval (re-approving to
      // release a later claim edit shouldn't re-announce) and only to an
      // inbox they've proven they own. A failed send never undoes approval.
      if (!sp.approved && sp.emailVerified && sp.realEmail) {
        const mail = speakerApprovedEmail(
          sp.name,
          `${baseUrl()}/speaker/${sp.accessToken}`,
          `${baseUrl()}/directory/speakers/${sp.id}`
        );
        const { delivered } = await sendEmail({ to: sp.realEmail, ...mail });
        note = delivered ? " Speaker emailed." : " Approval email NOT delivered (check Resend).";
      }
    }
    // Moderator manually curates a speaker's LinkedIn (e.g. looked it up
    // themselves for a scraped listing). Empty value clears it.
    if (action === "set_linkedin") {
      if (entityType !== "speaker") return jsonError(400, "set_linkedin applies to speakers");
      const v = (value ?? "").trim();
      let normalized = "";
      if (v) {
        const withProto = /^https?:\/\//i.test(v) ? v : `https://${v}`;
        try {
          const u = new URL(withProto);
          if (!/(^|\.)linkedin\.com$/.test(u.hostname)) return jsonError(400, "Must be a linkedin.com URL");
          normalized = withProto;
        } catch {
          return jsonError(400, "Must be a valid LinkedIn URL");
        }
      }
      await prisma.speaker.update({ where: { id: entityId }, data: { linkedinUrl: normalized } });
    }
    if (action === "delete") await t.delete({ where: { id: entityId } });
  } catch {
    return jsonError(404, "Entity not found");
  }
  return NextResponse.json({ ok: true, message: `${action} applied.${note}` });
}
