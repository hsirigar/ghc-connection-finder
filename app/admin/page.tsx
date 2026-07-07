import { prisma } from "@/lib/db";
import { baseUrl } from "@/lib/verification";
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
          <button className="rounded-lg bg-purple-700 px-4 py-2 text-sm text-white">Enter</button>
        </form>
      </div>
    );
  }

  const [attendees, speakers, companies, pendingTokens, lastSync] = await Promise.all([
    prisma.attendee.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.speaker.findMany({ orderBy: { createdAt: "desc" }, include: { sessions: true } }),
    prisma.company.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.verificationToken.findMany({ where: { usedAt: null }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.meta.findUnique({ where: { key: "last_ghc_sync" } }),
  ]);

  const emailConfigured = Boolean(process.env.RESEND_API_KEY);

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

      {/* Always shown to the admin (not only in dev mode): if the email
          provider rejects a send (e.g. Resend test-mode restrictions), this
          is the only way to recover the link. */}
      {pendingTokens.length > 0 && (
        <section className="rounded-xl border border-blue-200 bg-blue-50 p-4">
          <h2 className="font-semibold text-sm mb-2">
            Pending verification links {emailConfigured ? "(emailed — listed here in case delivery failed)" : "(dev mode — would have been emailed)"}
          </h2>
          <ul className="space-y-1 text-xs">
            {pendingTokens.map((t) => (
              <li key={t.token}>
                <span className="text-stone-500">
                  [{t.purpose}] {t.entityType}:
                </span>{" "}
                <a className="text-purple-800 underline break-all" href={`${baseUrl()}/verify/${t.token}`}>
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
          detail: [s.company, `${s.sessions.length} session(s)`, s.source].filter(Boolean).join(" · "),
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
          detail: [a.roleType, a.contactVisible ? "visible" : "hidden"].join(" · "),
          verified: a.emailVerified,
          flagged: a.flagged,
        }))}
        adminToken={adminToken!}
      />
    </div>
  );
}

function AdminTable({
  title,
  rows,
  adminToken,
}: {
  title: string;
  rows: { id: string; entityType: "attendee" | "speaker" | "company"; name: string; detail: string; verified: boolean; flagged: boolean }[];
  adminToken: string;
}) {
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-stone-500">None yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-stone-100 last:border-0">
                  <td className="px-3 py-2 font-medium">{r.name}</td>
                  <td className="px-3 py-2 text-stone-500 text-xs">{r.detail}</td>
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
                    <AdminRowActions adminToken={adminToken} entityType={r.entityType} entityId={r.id} flagged={r.flagged} verified={r.verified} />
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
