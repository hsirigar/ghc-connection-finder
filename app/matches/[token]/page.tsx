import Link from "next/link";
import { prisma } from "@/lib/db";
import { computeMatchesForAttendee } from "@/lib/matching";
import type { CompanyMatch, PersonMatch, SessionMatch, SpeakerMatch } from "@/lib/matching";
import { publicAttendee, publicCompany, publicSession, publicSpeaker } from "@/lib/publicShape";
import { fromJson } from "@/lib/serialize";
import { track } from "@/lib/track";
import { MatchSection, type MatchCardData } from "@/components/MatchSections";
import { TokenSaver } from "@/components/planner";
import { DeleteMyProfile } from "./delete";

export const dynamic = "force-dynamic";

// Personal match page, addressed by the attendee's secret access token
// (delivered via verified email - no accounts/passwords). Four sections per
// spec §12, each previewing the strongest matches with a "See all" toggle.
// The page is permanent: attendees can come back to it any time, and matches
// refresh automatically as the catalog and community grow.

const STALE_MS = 15 * 60 * 1000;

export default async function MatchesPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const attendee = await prisma.attendee.findUnique({ where: { accessToken: token } });

  if (!attendee) {
    return (
      <div className="mx-auto max-w-md text-center py-12 space-y-2">
        <h1 className="text-xl font-semibold">Page not found</h1>
        <p className="text-sm text-stone-600">This match link is invalid or the profile was deleted.</p>
      </div>
    );
  }
  // Hard gate: no matches of any kind before email verification (spec §6).
  if (!attendee.emailVerified) {
    return (
      <div className="mx-auto max-w-md text-center py-12 space-y-2">
        <h1 className="text-xl font-semibold">Almost there</h1>
        <p className="text-sm text-stone-600">Verify your email first. Check your inbox (and spam folder) for the confirmation link.</p>
      </div>
    );
  }

  // Lazy freshness: recompute if results are missing or stale, so new
  // speakers/companies/attendees show up without a standing batch scheduler.
  let result = await prisma.matchResult.findUnique({ where: { attendeeId: attendee.id } });
  // eslint-disable-next-line react-hooks/purity -- server component rendered per request (force-dynamic); wall-clock staleness check is intentional
  if (!result || Date.now() - result.computedAt.getTime() > STALE_MS) {
    await computeMatchesForAttendee(attendee.id);
    result = await prisma.matchResult.findUnique({ where: { attendeeId: attendee.id } });
  }

  const speakerMatches: SpeakerMatch[] = JSON.parse(result?.topSpeakers ?? "[]");
  const sessionMatches: SessionMatch[] = JSON.parse(result?.topSessions ?? "[]");
  const personMatches: PersonMatch[] = JSON.parse(result?.topPeople ?? "[]");
  const companyMatches: CompanyMatch[] = JSON.parse(result?.topCompanies ?? "[]");

  // Resolve matched IDs to public shapes (never raw rows) - spec §5.
  const [speakers, sessions, people, companies] = await Promise.all([
    prisma.speaker.findMany({ where: { id: { in: speakerMatches.map((m) => m.speakerId) } }, include: { sessions: true } }),
    prisma.session.findMany({ where: { id: { in: sessionMatches.map((m) => m.sessionId) } }, include: { speaker: true } }),
    prisma.attendee.findMany({ where: { id: { in: personMatches.map((m) => m.attendeeId) } } }),
    prisma.company.findMany({ where: { id: { in: companyMatches.map((m) => m.companyId) } } }),
  ]);
  const speakerById = new Map(speakers.map((s) => [s.id, publicSpeaker(s)]));
  const sessionById = new Map(sessions.map((s) => [s.id, { ...publicSession(s), speakerName: s.speaker.name }]));
  const personById = new Map(people.map((p) => [p.id, publicAttendee(p)]));
  const companyById = new Map(companies.map((c) => [c.id, publicCompany(c)]));

  const sessionCards: MatchCardData[] = sessionMatches.flatMap((m) => {
    const s = sessionById.get(m.sessionId);
    if (!s) return [];
    return [{
      id: m.sessionId,
      href: `/directory/speakers/${s.speakerId}`,
      percent: m.percent,
      title: s.sessionTitle,
      subtitle: [s.sessionType, s.speakerName, s.sessionTime ?? "time TBA", s.sessionLocation].filter(Boolean).join(" · "),
      why: m.why,
      tags: s.topics,
      plan: { entityType: "session" as const, entityId: s.id },
    }];
  });

  const speakerCards: MatchCardData[] = speakerMatches.flatMap((m) => {
    const s = speakerById.get(m.speakerId);
    if (!s) return [];
    return [{
      id: m.speakerId,
      href: `/directory/speakers/${s.id}`,
      percent: m.percent,
      title: s.name,
      subtitle: [s.title, s.company].filter(Boolean).join(" · "),
      why: m.why,
      tags: [...new Set(s.sessions.flatMap((x) => x.topics))],
      linkedin: s.linkedinUrl || undefined,
      plan: { entityType: "speaker" as const, entityId: s.id },
    }];
  });

  const personCards: MatchCardData[] = personMatches.flatMap((m) => {
    const p = personById.get(m.attendeeId);
    if (!p) return [];
    // No tags: another attendee's questionnaire answers are private. The
    // "why" only ever references interests the two of them share.
    return [{
      id: m.attendeeId,
      href: `/directory/attendees/${p.id}`,
      percent: m.percent,
      title: p.name,
      subtitle: p.roleType?.replace(/_/g, " ") ?? "",
      why: m.why,
      icebreaker: m.icebreaker,
      tags: [],
      linkedin: p.linkedinUrl || undefined,
      plan: { entityType: "attendee" as const, entityId: p.id },
    }];
  });

  const companyCards: MatchCardData[] = companyMatches.flatMap((m) => {
    const c = companyById.get(m.companyId);
    if (!c) return [];
    return [{
      id: m.companyId,
      href: `/directory/companies/${c.id}`,
      percent: m.percent,
      title: c.name,
      subtitle: [c.boothLocation && `Booth: ${c.boothLocation}`, c.rolesHiring.slice(0, 3).join(", ")].filter(Boolean).join(" · "),
      why: m.why,
      prep: m.prepBlurb,
      tags: c.focusAreas,
      linkedin: c.companyLinkedin || undefined,
      website: c.companyWebsite || undefined,
      plan: { entityType: "company" as const, entityId: c.id },
    }];
  });

  const isStudentBranch = attendee.roleType === "student" || attendee.roleType === "career_switcher";
  const firstName = attendee.name.split(" ")[0];
  // Card-first signups reach here with no questionnaire data; nudge them to
  // fill it in rather than showing four empty sections with no explanation.
  const profileEmpty =
    fromJson(attendee.topicsOfInterest).length === 0 &&
    fromJson(attendee.goals).length === 0 &&
    attendee.freeTextGoal.trim().length === 0;

  track("match_page_view", { attendeeId: attendee.id });

  if (profileEmpty) {
    return (
      <div className="mx-auto max-w-xl py-12 text-center space-y-4">
        <TokenSaver token={token} />
        <h1 className="text-2xl font-bold">Add your interests to get matches, {firstName}</h1>
        <p className="text-sm text-stone-600">
          You signed up for a QR card, so we don&apos;t have your goals and interests yet. Tell us what you&apos;re
          after at GHC and we&apos;ll match you to the right speakers, sessions, companies, and people.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href={`/me/${token}`} className="rounded-lg bg-accent-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-800">
            Add my interests
          </Link>
          <Link href={`/me/${token}/card`} className="rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-sm text-accent-800 hover:border-accent-400">
            Back to my QR card
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <TokenSaver token={token} />
      <div className="rounded-xl bg-accent-50 border border-accent-100 p-6">
        <h1 className="text-2xl font-bold">Your GHC matches, {firstName}</h1>
        <p className="text-sm text-stone-600 mt-1">
          Matched from your interests: strongest first, and only what clears the match threshold (no padding).
          <strong> Bookmark this page</strong>. This link is your private key, and matches refresh as new speakers,
          sessions, companies, and attendees join.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={`/plan/${token}`} className="inline-block rounded-lg bg-accent-700 px-4 py-2 text-sm font-medium text-white hover:bg-accent-800">
            Open my GHC plan →
          </Link>
          <Link href={`/me/${token}/card`} className="inline-block rounded-lg border border-accent-300 bg-white px-4 py-2 text-sm font-medium text-accent-800 hover:border-accent-500">
            My QR intro card
          </Link>
        </div>
      </div>

      <MatchSection
        title="🗓 Sessions picked for you"
        blurb="Talks and workshops matching what you said you want out of GHC. Note: most abstracts aren't published yet, so session matching currently runs on titles; it sharpens automatically as GHC publishes full descriptions."
        emptyText="No sessions clear the bar yet. Most GHC session abstracts publish closer to the event, so check back."
        cards={sessionCards}
      />

      <MatchSection
        title="🎤 Speakers in your field"
        blurb="People on stage whose expertise lines up with your interests. Worth catching right after their talk."
        emptyText="No speakers clear the bar yet. Check back as the catalog grows."
        cards={speakerCards}
      />

      <MatchSection
        title="🤝 Attendees with similar interests"
        blurb="Mutual matches only: you both opted into being visible."
        emptyText={
          attendee.contactVisible
            ? "No mutual attendee matches yet. This fills in as more people join and opt into visibility."
            : "You opted out of attendee matching. Re-submit the questionnaire with visibility on to appear here."
        }
        cards={personCards}
      />

      {isStudentBranch && (
        <MatchSection
          title="🏢 Companies to visit"
          blurb="Only companies with confirmed open roles compatible with what you're seeking, each with a prep note."
          emptyText="No companies with confirmed roles match yet. Exhibitors appear here once they list what they're hiring for. Browse the full exhibitor directory meanwhile."
          cards={companyCards}
        />
      )}

      <div className="border-t border-stone-200 pt-6 flex flex-wrap items-center gap-4 text-sm">
        <Link href={`/me/${token}`} className="text-accent-800 underline">
          View / edit my answers
        </Link>
        <Link href="/directory/speakers" className="text-accent-800 underline">
          Browse the full directory
        </Link>
        <DeleteMyProfile token={token} />
      </div>
    </div>
  );
}
