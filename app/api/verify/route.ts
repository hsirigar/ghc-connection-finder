import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { computeMatchesForAttendee, recomputeAllMatches } from "@/lib/matching";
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

  if (result.purpose === "verify_email" && result.entityType === "attendee") {
    // Compute this attendee's matches now so their results page is instant.
    await computeMatchesForAttendee(result.entityId).catch((e) => console.error("[matching]", e));
  } else if (result.purpose === "verify_email") {
    // A speaker/company just went live - existing attendees' matches are
    // stale (spec §8 spirit). Recompute in the background; don't block the
    // verifying user on it.
    recomputeAllMatches().catch((e) => console.error("[matching]", e));
  }

  return NextResponse.json({
    ok: true,
    purpose: result.purpose,
    entityType: result.entityType,
    accessToken: result.accessToken,
  });
}
