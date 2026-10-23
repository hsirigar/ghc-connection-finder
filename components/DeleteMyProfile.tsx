"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { clearStoredToken } from "@/components/planner";

// Self-serve deletion (spec §7). The access token in the URL is the ownership
// proof. Lived on the matches page until that was unlinked; now on My profile.
export function DeleteMyProfile({ token }: { token: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function doDelete() {
    setBusy(true);
    const res = await fetch(`/api/me?token=${encodeURIComponent(token)}`, { method: "DELETE" });
    setBusy(false);
    if (res.ok) {
      // The token now points at nothing; leaving it stored would keep the
      // nav in its signed-in state with dead links.
      clearStoredToken();
      router.push("/?deleted=1");
    }
  }

  if (!confirming) {
    return (
      <button onClick={() => setConfirming(true)} className="text-red-600 underline">
        Delete my profile &amp; data
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <span className="text-red-700">Permanently delete everything?</span>
      <button onClick={doDelete} disabled={busy} className="rounded bg-red-600 px-2 py-1 text-white text-xs disabled:opacity-50">
        {busy ? "Deleting…" : "Yes, delete"}
      </button>
      <button onClick={() => setConfirming(false)} className="text-stone-600 underline text-xs">
        Cancel
      </button>
    </span>
  );
}
