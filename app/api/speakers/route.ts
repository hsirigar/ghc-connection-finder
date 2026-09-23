import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { newAccessToken } from "@/lib/tokens";
import { isLocalhost, jsonError, zodMessage } from "@/lib/api";
import { fuzzySearch, LIKELY_DUPLICATE_SCORE } from "@/lib/fuzzy";
import { checkAndLogSubmission } from "@/lib/ratelimit";
import { toJson } from "@/lib/serialize";
import { speakerSchema } from "@/lib/validation";
import { issueVerification } from "@/lib/verification";

// POST /api/speakers - "Add yourself" as a speaker (spec §2 option 2).
// Pass { confirmNew: true } to override the likely-duplicate check after the
// user has seen the "Did you mean:" prompt.
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Invalid JSON body");
  }

  const parsed = speakerSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, zodMessage(parsed.error));
  const s = parsed.data;

  if (body.confirmNew !== true) {
    const all = await prisma.speaker.findMany({ include: { sessions: true } });
    const dupes = fuzzySearch(s.name, all, (sp) => [sp.name], LIKELY_DUPLICATE_SCORE).slice(0, 3);
    if (dupes.length > 0) {
      return jsonError(409, "A similar speaker already exists. Did you mean one of these?", {
        duplicates: dupes.map((d) => ({
          id: d.item.id,
          name: d.item.name,
          company: d.item.company,
          sessionTitles: d.item.sessions.map((x) => x.sessionTitle),
        })),
      });
    }
  }

  const rl = await checkAndLogSubmission(req, s.realEmail, "speaker");
  if (!rl.allowed) return jsonError(429, rl.reason!);

  const speaker = await prisma.speaker.create({
    data: {
      accessToken: newAccessToken(),
      name: s.name,
      title: s.title ?? null,
      company: s.company ?? null,
      linkedinUrl: s.linkedinUrl,
      realEmail: s.realEmail,
      source: "self_added",
      sessions: {
        create: {
          sessionTitle: s.sessionTitle,
          sessionType: s.sessionType,
          sessionAbstract: s.sessionAbstract,
          track: s.track ?? null,
          topics: toJson(s.topics),
          sessionTime: s.sessionTime ?? null,
          sessionLocation: s.sessionLocation ?? null,
        },
      },
    },
  });

  const { link, delivered } = await issueVerification("speaker", speaker.id, s.realEmail);

  return NextResponse.json({
    ok: true,
    message:
      "Check your email (including spam) for a confirmation link. After you verify, a moderator does a quick identity check (usually within a day) and your listing goes live.",
    ...(isLocalhost() && !delivered ? { devVerifyUrl: link } : {}),
  });
}
