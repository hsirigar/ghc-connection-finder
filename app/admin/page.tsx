import { prisma } from "@/lib/db";
import { baseUrl } from "@/lib/verification";
import { AdminRowActions } from "./controls";

export const dynamic = "force-dynamic";

// Basic moderation view (spec §6): review pending/flagged accounts and see
// dev-mode verification links. The GHC sync controls, speaker identity review
// and speaker/company tables were removed with the catalog (devlog Phase 45);
// those rows are still in the database.
// Protected by ADMIN_TOKEN passed as ?adminToken= (single-operator project;
// a full auth system would be overkill).
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ adminToken?: string }> }) {
  const { adminToken } = await searchParams;
  const authed = Boolean(process.env.ADMIN_TOKEN) && adminToken === process.env.ADMIN_TOKEN;

  if (!authed) {
    return (
      <div className="mx-auto max-w-md py-12 space-y-4">
        <h1>Admin</h1>
        <form method="GET" className="flex gap-2">
          <input name="adminToken" type="password" placeholder="Admin token" className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm" />
          <button className="rounded-lg bg-accent-700 px-4 py-2 text-sm text-white">Enter</button>
        </form>
      </div>
    );
  }

  // eslint-disable-next-line react-hooks/purity -- server component rendered per request (force-dynamic); wall-clock window is intentional
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [attendees, pendingTokens, contactCount, openFollowUps, eventRows] = await Promise.all([
    prisma.attendee.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.verificationToken.findMany({ where: { usedAt: null }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.contact.count(),
    prisma.followUp.count({ where: { status: "open" } }),
    prisma.appEvent.groupBy({ by: ["name"], _count: true, where: { createdAt: { gte: thirtyDaysAgo } } }),
  ]);

  const emailConfigured = Boolean(process.env.RESEND_API_KEY);

  // --- Product metrics (see EVALUATION.md for definitions) ---
  const verifiedAttendees = attendees.filter((a) => a.emailVerified);
  const events = Object.fromEntries(eventRows.map((e) => [e.name, e._count]));

  return (
    <div className="space-y-8">
      <h1>Moderation</h1>
      <p className="text-xs text-stone-500">Email delivery: {emailConfigured ? "Resend" : "dev mode (links shown below)"}</p>

      <section className="rounded-xl border border-stone-200 bg-white p-4">
        <h2 className="font-semibold text-sm mb-3">Metrics (last 30 days unless noted)</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <Metric label="Signups" value={events["attendee_created"] ?? 0} />
          <Metric label="Verified accounts (all time)" value={verifiedAttendees.length} />
          <Metric label="Card views" value={(events["card_viewed"] ?? 0) + (events["docs_card_viewed"] ?? 0)} />
          <Metric label="Contacts added" value={events["contact_added"] ?? 0} />
          <Metric label="Contacts (all time)" value={contactCount} />
          <Metric label="Open follow-ups (now)" value={openFollowUps} />
          <Metric label="Email failures" value={events["email_delivery_failed"] ?? 0} />
        </div>
      </section>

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
        title={`Accounts (${attendees.length})`}
        rows={attendees.map((a) => ({
          id: a.id,
          entityType: "attendee" as const,
          name: a.name,
          detail: [a.organization, a.createdAt.toISOString().slice(0, 10)].filter(Boolean).join(" · "),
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
