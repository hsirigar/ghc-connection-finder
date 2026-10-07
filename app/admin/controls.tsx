"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

async function callAction(adminToken: string, body: Record<string, unknown>): Promise<string> {
  const res = await fetch("/api/admin/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-admin-token": adminToken },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return res.ok ? data.message : `Error: ${data.error}`;
}

export function AdminControls({ adminToken }: { adminToken: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function run(action: "recompute_matches" | "run_sync") {
    setBusy(action);
    setMsg(await callAction(adminToken, { action }));
    setBusy(null);
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {msg && <span className="text-xs text-stone-600">{msg}</span>}
      <button
        onClick={() => run("run_sync")}
        disabled={busy !== null}
        className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm hover:border-accent-400 disabled:opacity-50"
      >
        {busy === "run_sync" ? "Syncing…" : "Sync GHC catalog now"}
      </button>
      <button
        onClick={() => run("recompute_matches")}
        disabled={busy !== null}
        className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm hover:border-accent-400 disabled:opacity-50"
      >
        {busy === "recompute_matches" ? "Recomputing…" : "Recompute all matches"}
      </button>
    </div>
  );
}

export function AdminRowActions({
  adminToken,
  entityType,
  entityId,
  flagged,
  verified,
  needsApproval,
  linkedinUrl,
}: {
  adminToken: string;
  entityType: "attendee" | "speaker" | "company";
  entityId: string;
  flagged: boolean;
  verified: boolean;
  needsApproval?: boolean;
  /** Speakers only: current LinkedIn, enables the manual-edit button. */
  linkedinUrl?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run(action: string, value?: string) {
    if (action === "delete" && !confirm("Permanently delete this entry?")) return;
    setBusy(true);
    const msg = await callAction(adminToken, { action, entityType, entityId, ...(value !== undefined ? { value } : {}) });
    setBusy(false);
    if (msg.startsWith("Error") || msg.includes("NOT delivered")) alert(msg);
    router.refresh();
  }

  function editLinkedin() {
    const v = prompt(
      "LinkedIn URL for this speaker (empty to clear):",
      linkedinUrl || "https://linkedin.com/in/"
    );
    if (v === null) return; // cancelled
    run("set_linkedin", v.trim());
  }

  const btn = "text-xs underline disabled:opacity-50";
  return (
    <div className="flex gap-2">
      {needsApproval && (
        <button disabled={busy} className={`${btn} font-semibold text-green-700`} onClick={() => run("approve")}>
          approve identity
        </button>
      )}
      {entityType === "speaker" && (
        <button disabled={busy} className={`${btn} text-accent-700`} onClick={editLinkedin}>
          {linkedinUrl ? "edit LinkedIn" : "set LinkedIn"}
        </button>
      )}
      <button disabled={busy} className={`${btn} text-amber-700`} onClick={() => run(flagged ? "unflag" : "flag")}>
        {flagged ? "unflag" : "flag"}
      </button>
      {!verified && (
        <button disabled={busy} className={`${btn} text-green-700`} onClick={() => run("verify")}>
          force-verify
        </button>
      )}
      <button disabled={busy} className={`${btn} text-red-700`} onClick={() => run("delete")}>
        delete
      </button>
    </div>
  );
}
