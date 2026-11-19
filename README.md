# Notecard

A conference companion for meeting people and actually following up with them. Live at [ghcconnect.me](https://ghcconnect.me).

I started building this as GHC Connection Finder, for the Grace Hopper Celebration 2026. GHC 26 got cancelled, so the app is now a general tool you can use at any conference. It has two parts:

- **QR intro card** (`/c/<slug>`): one scan shares your LinkedIn, GitHub and any other links, and the person scanning can save it to their photos. The link never changes, so it's safe to print on business cards. Documents like a resume stay off the public card; you unlock them for one person at a time with a short code that expires.
- **My people**: the people you met, tagged by event. After a conversation you dictate a quick voice note, and it gets turned into a summary, any commitments you made, and a draft follow-up. You also get reminders, a short recap before you message someone again, search across your own notes, and a debrief per event. All of it is private to you.

Not affiliated with or endorsed by AnitaB.org or the Grace Hopper Celebration.

### The original GHC features

The GHC-specific parts are still in the code but no longer linked from the app (their routes redirect): a questionnaire that matched attendees to speakers, sessions, companies and other attendees, a personal session planner with calendar export, searchable directories, and a weekly sync of the official GHC session catalog. I kept them because the same setup could work for another conference's program.

## Running it locally

You need Node and a local PostgreSQL. No accounts or API keys are needed for development.

```bash
cp .env.example .env     # then point DATABASE_URL at your local Postgres
npm install
npx prisma migrate dev
npm run dev              # http://localhost:3000
```

In development:
- Verification emails aren't sent. The link is printed in the server console and also shown on `/admin` (use `ADMIN_TOKEN` from `.env`).
- Embeddings run locally. The model (about 25 MB) downloads on first use and is cached after that.
- Without `GROQ_API_KEY`, notes are saved as you type them, without AI summaries, follow-up drafts or transcription. Everything else works the same.

## How it's built

- **Next.js 16** on one Node server, **Prisma 6** with **PostgreSQL**.
- **No passwords.** You sign in with a link sent to your email. Pages that belong to you are addressed by a secret token in the URL.
- **Privacy is enforced on the server.** Every object that goes back to the browser passes through `lib/publicShape.ts`, so emails, tokens and private answers can't leak by accident. Rate-limit records store hashes, never raw emails or IPs. You can delete your own data at any time, instantly.
- **Voice notes are dictated after the conversation**, never recorded live. Audio is transcribed and then thrown away; only the text is kept.
- **LinkedIn is never scraped.** To add someone's background, you upload the PDF LinkedIn lets you export ("Save to PDF"); the app keeps the text and discards the file.

### Models

| What | Model | Cost |
|---|---|---|
| Embeddings (search, matching) | `all-MiniLM-L6-v2` running in the Node process via transformers.js | free |
| Summaries, follow-ups, explanations | Groq `llama-3.3-70b-versatile` | free tier |
| Transcription | Groq `whisper-large-v3` | free tier |

At a few thousand profiles, brute-force cosine similarity in memory takes a few milliseconds, so there's no vector database.

### Hosting

Everything runs on free tiers: Render for the app, Neon for Postgres, Resend for email, and UptimeRobot and Grafana Cloud for monitoring. The domain came free for the first year with the GitHub Student Developer Pack.

The app needs a long-running Node server (it loads the embedding model and runs scheduled jobs), which is why it's on Render and not a serverless host.

## Deploying

1. Copy `.env.example` to `.env` and set `DATABASE_URL`, `APP_BASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, a strong `ADMIN_TOKEN`, and optionally `GROQ_API_KEY`.
2. `npx prisma migrate deploy && npm run build && npm start`
3. Serve it over HTTPS (Render handles this for you).

## Scripts

- `npm run dev`, `npm run build`, `npm start`
- `npm run typecheck`, `npm run lint`
- `npm run e2e`: end-to-end tests against a running server (sign-up, verification, card sharing, privacy checks). Cleans up its own test data.
- `npm run reminders`: sends follow-up reminder emails (GitHub Actions runs this on a schedule)
- `npm run sync`: pulls the GHC catalog (no longer scheduled)
- `npx prisma studio`: browse the database
