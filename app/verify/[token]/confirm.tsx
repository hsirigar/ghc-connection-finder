"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Notice } from "@/components/forms";

export function VerifyConfirm({ token, purpose, entityType }: { token: string; purpose: "verify_email" | "delete_data"; entityType: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const isDelete = purpose === "delete_data";

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
      } else if (data.purpose === "verify_email" && data.entityType === "attendee" && data.accessToken) {
        router.push(`/matches/${data.accessToken}`);
      } else if (data.purpose === "verify_email") {
        setDone("Your listing is verified and now live in the directory. Thanks!");
      } else {
        setDone("Your data has been permanently deleted.");
      }
    } catch {
      setError("Network error — please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="mx-auto max-w-md py-12">
        <Notice kind="success">{done}</Notice>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md text-center space-y-4 py-12">
      <h1 className="text-xl font-semibold">{isDelete ? "Confirm deletion" : "Confirm your email"}</h1>
      <p className="text-sm text-stone-600">
        {isDelete
          ? `This permanently deletes your ${entityType} data from GHC Connection Finder. This cannot be undone.`
          : entityType === "attendee"
            ? "Click below to verify your email and see your matches."
            : "Click below to verify your email and make your listing live."}
      </p>
      {error && <Notice kind="error">{error}</Notice>}
      <button
        onClick={confirm}
        disabled={busy}
        className={`rounded-lg px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50 ${
          isDelete ? "bg-red-600 hover:bg-red-700" : "bg-purple-700 hover:bg-purple-800"
        }`}
      >
        {busy ? "Working…" : isDelete ? "Permanently delete my data" : entityType === "attendee" ? "Verify & see my matches" : "Verify my listing"}
      </button>
    </div>
  );
}
