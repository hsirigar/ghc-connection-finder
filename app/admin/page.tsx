import { prisma } from "@/lib/db";
import { baseUrl } from "@/lib/verification";
import { SYNC_ATTEMPT_KEY, SYNC_STATUS_KEY, describeAnomaly, type SyncAnomaly } from "@/lib/sync";
import { AdminControls, AdminRowActions } from "./controls";

export const dynamic = "force-dynamic";

// Basic moderation view (spec §6): review pending/flagged entries, see
// dev-mode verification links, trigger the sync job and match recompute.
// Protected by ADMIN_TOKEN passed as ?adminToken= (single-operator project;
// a full auth system would be overkill).
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ adminToken?: string }> }) {
  const { adminToken } = await searchParams;
  const authed = Boolean(process.env.ADMIN_TOKEN) && adminToken === process.env.ADMIN_TOKEN;

  if (!authed) {
    return (
      <div className="mx-auto max-w-md py-12 space-y-4">
        <h1 className="text-xl font-semibold">Admin</h1>
        <form method="GET" className="flex gap-2">
          <input name="adminToken" type="password" placeholder="Admin token" className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm" />
          <button className="rounded-lg bg-accent-700 px-4 py-2 text-sm text-white">Enter</button>
        </form>
      </div>
    );
  }

  // eslint-disable-next-line react-hooks/purity -- server component rendered per request (force-dynamic); wall-clock window is intentional
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [attendees, speakers, companies, pendingTokens, lastSync, matchResults, planItemCount, eventRows, syncStatusRow] =
    await Promise.all([
      prisma.attendee.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.speaker.findMany({ orderBy: { createdAt: "desc" }, include: { sessions: true } }),
      prisma.company.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.verificationToken.findMany({ where: { usedAt: null }, orderBy: { createdAt: "desc" }, take: 30 }),
      prisma.meta.findUnique({ where: { key: SYNC_ATTEMPT_KEY } }),
      prisma.matchResult.findMany(),
      prisma.planItem.count(),
      prisma.appEvent.groupBy({ by: ["name"], _count: true, where: { createdAt: { gte: thirtyDaysAgo } } }),
      prisma.meta.findUnique({ where: { key: SYNC_STATUS_KEY } }),
    ]);

  // Last sync outcome, so a feed that stopped arriving is visible here and not
  // only in the host's logs. A malformed row is treated as "no status yet".
  let syncStatus: { ok?: boolean; summary?: string; anomalies?: SyncAnomaly[] } | null = null;
  try {
    if (syncStatusRow) syncStatus = JSON.parse(syncStatusRow.value);
  } catch {
    syncStatus = null;
  }

  const emailConfigured = Boolean(process.env.RESEND_API_KEY);

  // --- Product metrics (see EVALUATION.md for definitions) ---
  const verifiedAttendees = attendees.filter((a) => a.emailVerified);
  const events = Object.fromEntries(eventRows.map((e) => [e.name, e._count]));
  const matchCounts = matchResults.map(
    (m) =>
      (JSON.parse(m.topSpeakers) as unknown[]).length +
      (JSON.parse(m.topSessions) as unknown[]).length +
      (JSON.parse(m.topPeople) as unknown[]).length +
      (JSON.parse(m.topCompanies) as unknown[]).length
  );
  const avgMatches = matchCounts.length > 0 ? Math.round(matchCounts.reduce((a, b) => a + b, 0) / matchCounts.length) : 0;
  const allSessions = speakers.flatMap((s) => s.sessions);
  const withAbstract = allSessions.filter((s) => s.sessionAbstract.trim().length > 0).length;
  const needsReview = speakers.filter((s) => s.emailVerified && !s.approved && !s.flagged);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold">Moderation</h1>
        <AdminControls adminToken={adminToken!} />
      </div>
      <p className="text-xs text-stone-500">
        Last GHC catalog sync: {lastSync ? new Date(lastSync.value).toLocaleString() : "never"} · Email delivery:{" "}
        {emailConfigured ? "Resend" : "dev mode (links shown below)"}
      </p>

      {syncStatus && syncStatus.ok === false && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2">
          <h2 className="font-semibold text-sm text-amber-900">⚠ Last catalog sync did not complete</h2>
          <p className="text-xs text-amber-900">{syncStatus.summary}</p>
          {(syncStatus.anomalies ?? []).length > 0 && (
            <ul className="list-disc pl-5 text-xs text-amber-900 space-y-1">
              {(syncStatus.anomalies ?? []).map((a, i) => (
                <li key={i}>{describeAnomaly(a)}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-amber-800">
            Existing catalog rows are untouched; they are simply not being refreshed. If the upstream catalog is
            mid-republish this clears itself on the next run.
          </p>
        </section>
      )}

      <section className="rounded-xl border border-stone-200 bg-white p-4">
        <h2 className="font-semibold text-sm mb-3">Metrics (last 30 days)</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <Metric label="Signups" value={events["attendee_created"] ?? 0} />
          <Metric label="Verified attendees" value={verifiedAttendees.length} />
          <Metric label="Match page views" value={events["match_page_view"] ?? 0} />
          <Metric label="Avg matches / attendee" value={avgMatches} />
          <Metric label="Planner items" value={planItemCount} />
          <Metric label="Calendar exports" value={events["ics_exported"] ?? 0} />
          <Metric label="Email failures" value={events["email_delivery_failed"] ?? 0} />
          <Metric label="Sessions w/ abstract" value={`${withAbstract}/${allSessions.length}`} />
        </div>
      </section>

      {needsReview.length > 0 && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <h2 className="font-semibold text-sm mb-2">Speaker identity review needed ({needsReview.length})</h2>
          <p className="text-xs text-stone-600 mb-2">
            Email verified; awaiting your identity check. Open their LinkedIn, compare it with the listing (name,
            company, session), then approve or delete. Approving also publishes any LinkedIn a claim added.
          </p>
          <AdminTable
            title=""
            rows={needsReview.map((s) => ({
              id: s.id,
              entityType: "speaker" as const,
              name: s.name,
              detail: [s.company, s.source, s.pendingLinkedin ? "claim adds LinkedIn ->" : null].filter(Boolean).join(" · "),
              link: s.pendingLinkedin || s.linkedinUrl || undefined,
              verified: s.emailVerified,
              flagged: s.flagged,
              needsApproval: true,
            }))}
            adminToken={adminToken!}
          />
        </section>
      )}

      {/* Always shown to the admin (not only in dev mode): if the email
          provider rejects a send (e.g. Resend test-mode restrictions), this
          is the only way to recover the link. */}
      {pendingTokens.length > 0 && (
        <section className="rounded-xl border border-blue-200 bg-blue-50 p-4">
          <h2 className="font-semibold text-sm mb-2">
            Pending verification links {emailConfigured ? "(emailed; listed here in case delivery failed)" : "(dev mode; would have been emailed)"}
          </h2>
          <ul className="space-y-1 text-xs">
            {pendingTokens.map((t) => (
              <li key={t.token}>
                <span className="text-stone-500">
                  [{t.purpose}] {t.entityType}:
                </span>{" "}
                <a className="text-accent-800 underline break-all" href={`${baseUrl()}/verify/${t.token}`}>
                  {baseUrl()}/verify/{t.token}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AdminTable
        title={`Speakers (${speakers.length})`}
        rows={speakers.map((s) => ({
          id: s.id,
          entityType: "speaker" as const,
          name: s.name,
          detail: [s.company, `${s.sessions.length} session(s)`, s.source, s.linkedinUrl ? null : "no LinkedIn"]
            .filter(Boolean)
            .join(" · "),
          link: s.linkedinUrl || undefined,
          linkedinUrl: s.linkedinUrl,
          verified: s.emailVerified,
          flagged: s.flagged,
        }))}
        adminToken={adminToken!}
      />
      <AdminTable
        title={`Companies (${companies.length})`}
        rows={companies.map((c) => ({
          id: c.id,
          entityType: "company" as const,
          name: c.name,
          detail: [c.contactName, c.source].filter(Boolean).join(" · "),
          verified: c.emailVerified,
          flagged: c.flagged,
        }))}
        adminToken={adminToken!}
      />
      <AdminTable
        title={`Attendees (${attendees.length})`}
        rows={attendees.map((a) => ({
          id: a.id,
          entityType: "attendee" as const,
          name: a.name,
          detail: [a.roleType ?? a.eventRole ?? "?", a.contactVisible ? "visible" : "hidden"].join(" · "),
          verified: a.emailVerified,
          flagged: a.flagged,
        }))}
        adminToken={adminToken!}
      />
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg bg-stone-50 border border-stone-100 px-3 py-2">
      <p className="text-lg font-semibold">{value}</p>
      <p className="text-xs text-stone-500">{label}</p>
    </div>
  );
}

function AdminTable({
  title,
  rows,
  adminToken,
}: {
  title: string;
  rows: { id: string; entityType: "attendee" | "speaker" | "company"; name: string; detail: string; link?: string; linkedinUrl?: string; verified: boolean; flagged: boolean; needsApproval?: boolean }[];
  adminToken: string;
}) {
  return (
    <section className="space-y-2">
      {title && <h2 className="font-semibold">{title}</h2>}
      {rows.length === 0 ? (
        <p className="text-sm text-stone-500">None yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-stone-100 last:border-0">
                  <td className="px-3 py-2 font-medium">{r.name}</td>
                  <td className="px-3 py-2 text-stone-500 text-xs">
                    {r.detail}
                    {r.link && (
                      <>
                        {" "}
                        <a href={r.link} target="_blank" rel="noopener noreferrer" className="text-accent-800 underline">
                          check LinkedIn ↗
                        </a>
                      </>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {r.flagged ? (
                      <span className="text-red-700 bg-red-50 border border-red-200 rounded-full px-2 py-0.5">flagged</span>
                    ) : r.verified ? (
                      <span className="text-green-700 bg-green-50 border border-green-200 rounded-full px-2 py-0.5">verified</span>
                    ) : (
                      <span className="text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">pending</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <AdminRowActions adminToken={adminToken} entityType={r.entityType} entityId={r.id} flagged={r.flagged} verified={r.verified} needsApproval={r.needsApproval} linkedinUrl={r.linkedinUrl} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
