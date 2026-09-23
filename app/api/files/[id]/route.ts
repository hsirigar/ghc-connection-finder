import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";
import { docsCardAllowsFile } from "@/lib/fileAccess";

// Serves uploaded card files. Two very different kinds live here:
//
//   photo    - the face on the QR intro card. Public by nature: the card is
//              meant to be shown to strangers. Cached.
//   document - a resume or similar. Never on the open card. Reading one
//              requires either the owner's access token (?token=) or the
//              owner's documents-card slug (?c=), the second QR they choose
//              to show. Served no-store and as an attachment so it does not
//              linger in caches or render inline in a shared browser.
//
// Unauthorized document reads return 404 rather than 403: the file id itself
// should not be confirmable.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await prisma.storedFile.findUnique({ where: { id } });
  if (!f) return jsonError(404, "Not found");

  const isPhoto = f.purpose === "photo";
  if (!isPhoto) {
    const url = new URL(req.url);
    const token = url.searchParams.get("token");
    const docsSlug = url.searchParams.get("c");

    let allowed = false;
    if (token) {
      const owner = await prisma.attendee.findUnique({ where: { accessToken: token }, select: { id: true } });
      allowed = owner?.id === f.attendeeId;
    }
    if (!allowed && docsSlug) allowed = await docsCardAllowsFile(f.attendeeId, id, docsSlug);
    if (!allowed) return jsonError(404, "Not found");
  }

  return new Response(Buffer.from(f.bytes), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Disposition": isPhoto ? `inline; filename="${f.name}"` : `attachment; filename="${f.name}"`,
      "Cache-Control": isPhoto ? "public, max-age=86400, immutable" : "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
