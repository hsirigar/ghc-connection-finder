"use client";

// Login for returning attendees: email + password reveals their personal
// pages (matches, plan, QR card). "Lost access" falls back to emailing the
// magic link, which also covers forgotten passwords.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, Notice, SubmitButton, TextInput } from "@/components/forms";

// A failing server does not always answer in JSON: an unhandled error in a
// route handler comes back as an empty 500, and a proxy or cold start can
// return an HTML page. Parsing that blindly threw inside the try below, so
// every server-side outage used to surface as "Network error. Please try
// again." and sent people to check a connection that was fine. Read the body
// defensively and let the status tell the true story.
async function postJson(url: string, body: unknown): Promise<{ res: Response; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data: Record<string, unknown> = {};
  try {
    const text = await res.text();
    if (text) data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = {};
  }
  return { res, data };
}

function errorText(res: Response, data: Record<string, unknown>): string {
  if (typeof data.error === "string" && data.error) return data.error;
  if (res.status === 503) {
    return "The service is temporarily unavailable. This is on our side; please try again in a few minutes.";
  }
  if (res.status >= 500) {
    return `Something went wrong on our side (error ${res.status}). Your connection is fine; please try again shortly.`;
  }
  return `Request failed (error ${res.status}). Please try again.`;
}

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
        const { res, data } = await postJson("/api/auth/login", { email, password });
        if (res.ok) router.push(`/matches/${data.accessToken}`);
        else setMsg({ ok: false, text: errorText(res, data) });
      } else {
        const { res, data } = await postJson("/api/auth/recover", { email });
        setMsg(
          res.ok
            ? { ok: true, text: data.message as string }
            : { ok: false, text: errorText(res, data) }
        );
      }
    } catch {
      // fetch itself rejected, so the request never reached us: this is the
      // only case that is genuinely the visitor's connection.
      setMsg({ ok: false, text: "Couldn't reach the server. Check your connection and try again." });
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
            className="text-sm text-accent-800 underline"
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
        <Link href="/attend" className="text-accent-800 underline">
          Take the questionnaire
        </Link>{" "}
        to get your matches.
      </p>
    </div>
  );
}
