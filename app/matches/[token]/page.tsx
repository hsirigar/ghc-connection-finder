import Link from "next/link";
import { prisma } from "@/lib/db";
import { computeMatchesForAttendee } from "@/lib/matching";
import type { CompanyMatch, PersonMatch, SessionMatch, SpeakerMatch } from "@/lib/matching";
import { publicAttendee, publicCompany, publicSession, publicSpeaker } from "@/lib/publicShape";
import { DeleteMyProfile } from "./delete";

export const dynamic = "force-dynamic";

// Personal match page, addressed by the attendee's secret access token
// (delivered via verified email — no accounts/passwords). Four sections per
// spec §12: attendee, speaker, session, and company matches, each showing its
// match percentage, threshold-cut rather than fixed top-k.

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
  if (!attendee.emailVerified) {
    return (
      <div className="mx-auto max-w-md text-center py-12 space-y-2">
        <h1 className="text-xl font-semibold">Almost there</h1>
        <p className="text-sm text-stone-600">Verify your email first — check your inbox for the confirmation link.</p>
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

  // Resolve matched IDs to public shapes (never raw rows) — spec §5.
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

  const isStudentBranch = attendee.roleType === "student" || attendee.roleType === "career_switcher";

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-bold">Your GHC matches, {attendee.name}</h1>
        <p className="text-sm text-stone-600 mt-1">
          Everything above the match threshold is shown — some people get 2 strong matches, some get 20. Bookmark this
          page; the link is your private key to it.
        </p>
      </div>

      <MatchSection title="Attendee matches" emptyText={attendee.contactVisible ? "No mutual attendee matches above the threshold yet — check back as more people join." : "You opted out of attendee matching. Re-submit the questionnaire with visibility on to get people matches."}>
        {personMatches.map((m) => {
          const p = personById.get(m.attendeeId);
          if (!p) return null;
          return (
            <MatchCard key={m.attendeeId} percent={m.percent} title={p.name} subtitle={p.roleType.replace(/_/g, " ")} linkedin={p.linkedinUrl}>
              <p>{m.why}</p>
              <p className="text-stone-500 italic mt-1">Icebreaker: {m.icebreaker}</p>
              {p.topicsOfInterest.length > 0 && <Tags tags={p.topicsOfInterest} />}
            </MatchCard>
          );
        })}
      </MatchSection>

      <MatchSection title="Speaker matches" emptyText="No speaker profiles above the threshold yet.">
        {speakerMatches.map((m) => {
          const s = speakerById.get(m.speakerId);
          if (!s) return null;
          return (
            <MatchCard key={m.speakerId} percent={m.percent} title={s.name} subtitle={[s.title, s.company].filter(Boolean).join(" · ")} linkedin={s.linkedinUrl}>
              <p>{m.why}</p>
              {s.sessions.length > 0 && (
                <p className="text-xs text-stone-500 mt-1">Sessions: {s.sessions.map((x) => x.sessionTitle).join(" · ")}</p>
              )}
            </MatchCard>
          );
        })}
      </MatchSection>

      <MatchSection title="Session matches" emptyText="No individual sessions above the threshold yet.">
        {sessionMatches.map((m) => {
          const s = sessionById.get(m.sessionId);
          if (!s) return null;
          return (
            <MatchCard key={m.sessionId} percent={m.percent} title={s.sessionTitle} subtitle={`${s.sessionType} · ${s.speakerName}${s.sessionTime ? ` · ${s.sessionTime}` : ""}${s.sessionLocation ? ` · ${s.sessionLocation}` : ""}`}>
              <p>{m.why}</p>
              {s.topics.length > 0 && <Tags tags={s.topics} />}
            </MatchCard>
          );
        })}
      </MatchSection>

      {isStudentBranch && (
        <MatchSection title="Company / role matches" emptyText="No recruiting companies above the threshold yet.">
          {companyMatches.map((m) => {
            const c = companyById.get(m.companyId);
            if (!c) return null;
            return (
              <MatchCard key={m.companyId} percent={m.percent} title={c.name} subtitle={[c.boothLocation && `Booth: ${c.boothLocation}`, c.rolesHiring.join(", ")].filter(Boolean).join(" · ")} linkedin={c.companyLinkedin} website={c.companyWebsite}>
                <p>{m.why}</p>
                <p className="mt-1 rounded bg-amber-50 border border-amber-200 px-2 py-1 text-amber-900">
                  <span className="font-medium">Prep:</span> {m.prepBlurb}
                </p>
              </MatchCard>
            );
          })}
        </MatchSection>
      )}

      <div className="border-t border-stone-200 pt-6 flex flex-wrap items-center gap-4 text-sm">
        <Link href="/directory/speakers" className="text-purple-800 underline">
          Browse the full directory
        </Link>
        <DeleteMyProfile token={token} />
      </div>
    </div>
  );
}

function MatchSection({ title, emptyText, children }: { title: string; emptyText: string; children: React.ReactNode }) {
  const items = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {items.length === 0 ? <p className="text-sm text-stone-500">{emptyText}</p> : <div className="grid gap-3 sm:grid-cols-2">{children}</div>}
    </section>
  );
}

function MatchCard({ percent, title, subtitle, linkedin, website, children }: { percent: number; title: string; subtitle?: string; linkedin?: string; website?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium">{title}</p>
          {subtitle && <p className="text-xs text-stone-500">{subtitle}</p>}
        </div>
        <span className="shrink-0 rounded-full bg-purple-100 text-purple-800 text-xs font-semibold px-2.5 py-1">{percent}% match</span>
      </div>
      <div className="text-sm text-stone-700 mt-2">{children}</div>
      <div className="mt-2 flex gap-3 text-xs">
        {linkedin && (
          <a href={linkedin} target="_blank" rel="noopener noreferrer" className="text-purple-800 underline">
            LinkedIn
          </a>
        )}
        {website && (
          <a href={website} target="_blank" rel="noopener noreferrer" className="text-purple-800 underline">
            Website
          </a>
        )}
      </div>
    </div>
  );
}

function Tags({ tags }: { tags: string[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1">
      {tags.slice(0, 8).map((t) => (
        <span key={t} className="rounded-full bg-stone-100 text-stone-600 text-xs px-2 py-0.5">
          {t}
        </span>
      ))}
    </div>
  );
}
