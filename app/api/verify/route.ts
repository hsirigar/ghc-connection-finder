import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { refreshOwnerEmbedding } from "@/lib/people";
import { track } from "@/lib/track";
import { consumeToken } from "@/lib/verification";

// POST /api/verify - consume a verification/deletion token. POST (not GET on
// the link itself) so email security scanners that prefetch URLs can't
// accidentally verify or, worse, delete data.
export async function POST(req: Request) {
  let body: { token?: string };
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }
  if (!body.token) return jsonError(400, "Missing token");

  const result = await consumeToken(body.token);
  if (!result.ok) return jsonError(400, result.error);
  track(result.purpose === "delete_data" ? "data_deleted" : "email_verified", { entityType: result.entityType });

  // A re-signup's deferred profile edits land inside consumeToken, so the
  // owner vector for the people sort is refreshed here, after them.
  if (result.purpose === "verify_email" && result.entityType === "attendee") {
    await refreshOwnerEmbedding(result.entityId).catch((e) => console.error("[people]", e));
  }

  return NextResponse.json({
    ok: true,
    purpose: result.purpose,
    entityType: result.entityType,
    accessToken: result.accessToken,
  });
}
