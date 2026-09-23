import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { publicSpeaker } from "@/lib/publicShape";
import { visibleSpeakerWhere } from "@/lib/visibility";
import { ExternalLinks, ProfileSection, ProfileShell, TagRow } from "@/components/ProfilePage";
import { AddToPlan } from "@/components/planner";
import { MetButton } from "@/components/MetButton";

export const dynamic = "force-dynamic";

export default async function SpeakerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Same visibility rules as the directory list - no peeking at hidden rows.
  const raw = await prisma.speaker.findFirst({ where: { id, ...visibleSpeakerWhere }, include: { sessions: true } });
  if (!raw) notFound();
  const s = publicSpeaker(raw);

  return (
    <ProfileShell
      backHref="/directory/speakers"
      backLabel="All speakers"
      title={s.name}
      subtitle={[s.title, s.company].filter(Boolean).join(" · ")}
      badge={`${s.sessions.length} session${s.sessions.length === 1 ? "" : "s"}`}
    >
      <div className="flex flex-wrap items-center gap-4">
        <ExternalLinks links={[{ label: "LinkedIn", href: s.linkedinUrl }]} />
        <AddToPlan entityType="speaker" entityId={s.id} small />
        <MetButton name={s.name} linkedinUrl={s.linkedinUrl} linkedSpeakerId={s.id} />
      </div>
      {!s.linkedinUrl && (
        <p className="text-xs text-stone-500">
          Imported from the official GHC catalog. No contact link until the speaker{" "}
          <Link href="/speak" className="underline text-accent-800">
            claims this listing
          </Link>
          .
        </p>
      )}

      <ProfileSection title="Sessions">
        <div className="space-y-3">
          {s.sessions.map((x) => (
            <div key={x.id} className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{x.sessionTitle}</p>
                  <p className="text-xs text-stone-500">
                    {[x.sessionType, x.track, x.sessionTime ?? "time TBA", x.sessionLocation].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <AddToPlan entityType="session" entityId={x.id} small />
              </div>
              {x.sessionAbstract ? (
                <p className="text-sm text-stone-700">{x.sessionAbstract}</p>
              ) : (
                <p className="text-xs text-stone-400 italic">Abstract not published in the GHC catalog yet.</p>
              )}
              <TagRow tags={x.topics} />
            </div>
          ))}
          {s.sessions.length === 0 && <p className="text-sm text-stone-500">No sessions listed yet.</p>}
        </div>
      </ProfileSection>
    </ProfileShell>
  );
}
