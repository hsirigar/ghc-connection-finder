"use client";

// The "I was given a code" half of selective sharing, on someone else's public
// card. Typing a code just navigates to ?k=<code>; the server decides whether
// anything unlocks, so nothing here is trusted and no locked content is ever
// sent to the browser unless the code was valid.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { UNLOCK_CODE_LENGTH } from "@/lib/tokens";

export function UnlockPanel({ slug, lockedTitles, failed }: { slug: string; lockedTitles: string[]; failed: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [open, setOpen] = useState(failed);

  if (lockedTitles.length === 0) return null;

  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-left">
      <div className="flex items-start gap-2">
        <span aria-hidden="true" className="text-lg leading-none">🔒</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-stone-800">
            {lockedTitles.length === 1 ? lockedTitles[0] : `${lockedTitles.length} items`} shared on request
          </p>
          <p className="mt-0.5 text-xs text-stone-600">
            Ask {open ? "them" : "for a code"} and enter it here to open {lockedTitles.length === 1 ? "it" : "them"}.
          </p>

          {open ? (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
                if (clean) router.push(`/c/${slug}?k=${encodeURIComponent(clean)}`);
              }}
            >
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder={"X".repeat(UNLOCK_CODE_LENGTH)}
                maxLength={UNLOCK_CODE_LENGTH + 2}
                autoCapitalize="characters"
                autoComplete="off"
                aria-label="Unlock code"
                aria-invalid={failed}
                className="w-32 rounded-lg border border-stone-300 px-3 py-2 text-center font-mono text-base tracking-widest uppercase"
              />
              <button
                type="submit"
                className="rounded-lg bg-accent-700 px-4 py-2 text-sm font-medium text-white hover:bg-accent-800"
              >
                Unlock
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="mt-2 text-xs font-medium text-accent-800 underline"
            >
              I have an unlock code
            </button>
          )}

          <p aria-live="polite" className="mt-2 text-xs text-red-700">
            {failed ? "That code is not valid, has expired, or has already been used up." : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
