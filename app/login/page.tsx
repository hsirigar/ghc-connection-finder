"use client";

// Login for returning attendees: email + password reveals their personal
// pages (matches, plan, QR card). "Lost access" falls back to emailing the
// magic link, which also covers forgotten passwords.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, Notice, SubmitButton, TextInput } from "@/components/forms";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "recover">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "login") {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const d = await res.json();
        if (res.ok) router.push(`/matches/${d.accessToken}`);
        else setMsg({ ok: false, text: d.error });
      } else {
        const res = await fetch("/api/auth/recover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const d = await res.json();
        setMsg(res.ok ? { ok: true, text: d.message } : { ok: false, text: d.error });
      }
    } catch {
      setMsg({ ok: false, text: "Network error. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{mode === "login" ? "Log in" : "Recover access"}</h1>
        <p className="text-sm text-stone-600 mt-1">
          {mode === "login"
            ? "Pick up where you left off: matches, plan, and QR card."
            : "We'll email your personal access link; from there you can also set a new password."}
        </p>
      </div>

      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" required>
          <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </Field>
        {mode === "login" && (
          <Field label="Password" required>
            <TextInput
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </Field>
        )}
        {msg && <Notice kind={msg.ok ? "success" : "error"}>{msg.text}</Notice>}
        <div className="flex items-center gap-4">
          <SubmitButton busy={busy}>{mode === "login" ? "Log in" : "Email my access link"}</SubmitButton>
          <button
            type="button"
            className="text-sm text-purple-800 underline"
            onClick={() => {
              setMode(mode === "login" ? "recover" : "login");
              setMsg(null);
            }}
          >
            {mode === "login" ? "Lost your link or password?" : "Back to login"}
          </button>
        </div>
      </form>

      <p className="text-sm text-stone-600">
        New here?{" "}
        <Link href="/attend" className="text-purple-800 underline">
          Take the questionnaire
        </Link>{" "}
        to get your matches.
      </p>
    </div>
  );
}
