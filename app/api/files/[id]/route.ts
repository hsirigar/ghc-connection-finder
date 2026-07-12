import { prisma } from "@/lib/db";
import { jsonError } from "@/lib/api";

// Serves uploaded card files (photos, resumes). Public by design: the QR
// card these belong to is meant to be shown to strangers at the event, and
// ids are unguessable cuids. Cache aggressively; content is immutable per id.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await prisma.storedFile.findUnique({ where: { id } });
  if (!f) return jsonError(404, "Not found");
  return new Response(Buffer.from(f.bytes), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Disposition": `inline; filename="${f.name}"`,
      "Cache-Control": "public, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
