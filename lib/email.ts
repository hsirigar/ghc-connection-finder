// Email delivery abstraction. Two modes:
//  - RESEND_API_KEY set  -> send via Resend HTTP API (free tier: 100/day,
//    3,000/month - plenty for this project's scale, and no SDK dependency).
//  - not set (dev)       -> log the link to the server console. The token is
//    also stored in the DB, so the admin page can show pending links, making
//    the whole flow testable with zero external accounts.

type SendArgs = {
  to: string;
  subject: string;
  html: string;
  text: string;
  // Extra SMTP headers, passed straight through to Resend. Used for
  // List-Unsubscribe on the recurring reminder mail, which Gmail and Outlook
  // surface as a native unsubscribe control; without it a repeating send
  // attracts spam reports that would damage delivery of the verification
  // mail too.
  headers?: Record<string, string>;
};

export async function sendEmail({ to, subject, html, text, headers }: SendArgs): Promise<{ delivered: boolean }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    // Dev mode. Deliberately NOT logging the recipient address (spec §7: never
    // log real emails); the console line only carries the link itself.
    console.log(`[email dev-mode] subject="${subject}"\n${text}`);
    return { delivered: false };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? "GHC Connection Finder <onboarding@resend.dev>",
      to: [to],
      subject,
      html,
      text,
      ...(headers ? { headers } : {}),
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    // Redact anything that looks like an email address before logging.
    console.error("[email] Resend error:", res.status, body.replace(/[^\s"@]+@[^\s"]+/g, "<redacted>"));
    return { delivered: false };
  }
  return { delivered: true };
}

export function verificationEmail(link: string, entityLabel: string) {
  const subject = "Confirm your GHC Connection Finder listing";
  const text = `Confirm your ${entityLabel} on GHC Connection Finder:\n${link}\n\nThis link is valid for 10 minutes and can be used once. If you didn't request this, ignore this email.`;
  const html = `<p>Confirm your ${entityLabel} on GHC Connection Finder:</p><p><a href="${link}">${link}</a></p><p>This link is valid for 10 minutes and can be used once. If you didn't request this, ignore this email.</p>`;
  return { subject, text, html };
}

// Re-submission of an already-registered address. The generic "confirm your
// listing" copy is wrong here and quietly dangerous: the answers waiting
// behind this link may have been written by someone else who merely knew the
// address, and a recipient who clicks out of habit would apply them. So the
// email has to say plainly that nothing has changed yet and that ignoring it
// is the safe move.
export function profileUpdateEmail(link: string) {
  const subject = "Confirm changes to your GHC Connection Finder profile";
  const intro =
    "Someone submitted the questionnaire using this email address. Your profile has NOT changed.";
  const body =
    "If that was you, confirm here to apply your new answers:";
  const warn =
    "If it wasn't you, ignore this email. Nothing will change, your existing profile and matches are untouched, and the link expires in 10 minutes.";
  return {
    subject,
    text: `${intro}\n\n${body}\n${link}\n\n${warn}`,
    html: `<p><strong>${intro}</strong></p><p>${body}</p><p><a href="${link}">${link}</a></p><p>${warn}</p>`,
  };
}

export type ReminderPayload = {
  name: string;
  peopleUrl: string;
  unsubscribeUrl: string;
  openFollowUps: { contactName: string; reason: string; draftMessage: string; overdueDays: number | null }[];
  staleContacts: { name: string; company: string | null; lastSeenDays: number }[];
};

// The monthly follow-up nudge. Plain text carries the whole message: the
// draft the AI already wrote is the payload, and it has to survive being
// copied out of any mail client without picking up formatting.
export function reminderEmail(p: ReminderPayload) {
  const lines: string[] = [`Hi ${p.name.split(" ")[0] || "there"},`, ""];

  if (p.openFollowUps.length > 0) {
    lines.push(`You have ${p.openFollowUps.length} follow-up${p.openFollowUps.length === 1 ? "" : "s"} still open:`, "");
    for (const f of p.openFollowUps) {
      const overdue = f.overdueDays !== null ? ` (due ${f.overdueDays} days ago)` : "";
      lines.push(`- ${f.contactName}${overdue}${f.reason ? `: ${f.reason}` : ""}`);
      if (f.draftMessage) lines.push(`  Draft you saved: ${f.draftMessage}`);
    }
    lines.push("");
  }

  if (p.staleContacts.length > 0) {
    lines.push("Going quiet:", "");
    for (const c of p.staleContacts) {
      lines.push(`- ${c.name}${c.company ? ` (${c.company})` : ""}, last noted ${c.lastSeenDays} days ago`);
    }
    lines.push("");
  }

  lines.push(`Open your people: ${p.peopleUrl}`, "", `Stop these reminders: ${p.unsubscribeUrl}`);

  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = [
    `<p>Hi ${esc(p.name.split(" ")[0] || "there")},</p>`,
    p.openFollowUps.length > 0
      ? `<p><strong>You have ${p.openFollowUps.length} follow-up${p.openFollowUps.length === 1 ? "" : "s"} still open:</strong></p><ul>${p.openFollowUps
          .map(
            (f) =>
              `<li>${esc(f.contactName)}${f.overdueDays !== null ? ` <em>(due ${f.overdueDays} days ago)</em>` : ""}${
                f.reason ? `: ${esc(f.reason)}` : ""
              }${f.draftMessage ? `<br><span style="color:#555">Draft you saved: ${esc(f.draftMessage)}</span>` : ""}</li>`
          )
          .join("")}</ul>`
      : "",
    p.staleContacts.length > 0
      ? `<p><strong>Going quiet:</strong></p><ul>${p.staleContacts
          .map((c) => `<li>${esc(c.name)}${c.company ? ` (${esc(c.company)})` : ""}, last noted ${c.lastSeenDays} days ago</li>`)
          .join("")}</ul>`
      : "",
    `<p><a href="${p.peopleUrl}">Open your people</a></p>`,
    `<p style="font-size:12px;color:#777"><a href="${p.unsubscribeUrl}">Stop these reminders</a></p>`,
  ]
    .filter(Boolean)
    .join("");

  return {
    subject: p.openFollowUps.length > 0 ? `${p.openFollowUps.length} follow-up${p.openFollowUps.length === 1 ? "" : "s"} waiting` : "People worth a message this month",
    text: lines.join("\n"),
    html,
    // One-click unsubscribe, honoured by Gmail and Outlook. Without it a
    // recurring send is far likelier to be marked spam, which would poison
    // deliverability for the verification mail too.
    headers: { "List-Unsubscribe": `<${p.unsubscribeUrl}>` },
  };
}

export function deletionEmail(link: string) {
  const subject = "Confirm deletion of your GHC Connection Finder data";
  const text = `Click to permanently delete your data from GHC Connection Finder:\n${link}\n\nThis link is valid for 10 minutes. If you didn't request this, ignore this email.`;
  const html = `<p>Click to permanently delete your data from GHC Connection Finder:</p><p><a href="${link}">${link}</a></p><p>This link is valid for 10 minutes. If you didn't request this, ignore this email.</p>`;
  return { subject, text, html };
}
