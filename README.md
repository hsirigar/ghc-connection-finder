# GHC Connection Finder (now: Notecard, a general conference companion)

> **October 23 2026:** GHC 26 was cancelled, and the live app at [ghcconnect.me](https://ghcconnect.me) is now a general conference tool with two parts: a **QR intro card** (`/c/<slug>`, safe to print, the link never changes) and **My people** (contacts tagged by event, dictated notes, AI-drafted follow-ups, reminders). The GHC-specific parts described below (questionnaire, matching, planner, directories, catalog sync) are **unlinked, not deleted**: their routes redirect and the sync no longer runs. See devlog Phase 45 and the status note at the top of ARCHITECTURE.md. The rest of this README describes the original GHC build.

**Originally:** an unofficial, community-built companion for the Grace Hopper Celebration covering the whole arc of the conference:

- **Before:** a rich, chip-based questionnaire produces personalized matches to speakers, sessions, recruiting companies, and mutually-visible attendees (with reciprocal help-pairing and explanations that cite exactly why), plus a personal planner with calendar export.
- **During:** a **QR intro card** (LinkedIn, GitHub, any links, shared in one scan and savable to the scanner's gallery) with **selective sharing** so documents like a resume stay off the public card and are released per conversation with a short-lived unlock code, one-tap **"I met them"** capture, and offline support (PWA) for venue Wi-Fi.
- **After:** a private **relationship memory layer** — dictate-after voice notes transcribed and AI-structured into summaries, commitments, and auto-drafted follow-ups; on-demand recall summaries and full reports per person; a grounded per-contact chatbot; natural-language search over your own notes; per-event debriefs. All date-aware, all private to you.

> This is an independent, community-built tool and is **not affiliated with or endorsed by AnitaB.org or the Grace Hopper Celebration** (stated in the site footer and About page).

**Documentation:** [ARCHITECTURE.md](ARCHITECTURE.md) (complete system design) · [OPERATIONS.md](OPERATIONS.md) (accounts, services, developer runbook) · [SECURITY.md](SECURITY.md) (security posture & open items) · [EVALUATION.md](EVALUATION.md) (metrics & monitoring) · [MEMORY-LAYER-SPEC.md](MEMORY-LAYER-SPEC.md) (proposed relationship-memory/follow-up feature) · [devlog.md](devlog.md) (the full build story, decision by decision)

## Quick start (zero accounts needed)

Requires a local PostgreSQL (already set up on this machine via Homebrew, running on port 5433 to avoid a pre-existing install on 5432):

```bash
# start local Postgres if it isn't running:
/opt/homebrew/opt/postgresql@17/bin/pg_ctl -D /opt/homebrew/var/postgresql@17 -o "-p 5433" start

npm install
npx prisma migrate dev   # applies migrations to DATABASE_URL from .env
npm run dev              # http://localhost:3000
```

That's it. In development:
- **Email verification links are printed to the server console** and listed on the admin page (`/admin`, token from `.env`: `ADMIN_TOKEN`) instead of being emailed. Open the link, click confirm, and the flow proceeds exactly as it would with real email.
- **Embeddings run locally** (model auto-downloads ~25 MB on first use, then cached). No API key.
- Pull the real GHC session catalog any time with `npm run sync` (also runs weekly in-process, and can be triggered from `/admin`).

## How it works

1. **Three entry flows** (`/attend`, `/speak`, `/company`): attendees fill a questionnaire (with a student/career-switcher branch); speakers and companies search existing listings first (fuzzy, trigram-based, so "google llc" finds "Google"), then claim their listing or add a new one — with a "Did you mean:" duplicate guard.
2. **Verification** (`lib/verification.ts`): every self-added entry stays `pending` and invisible until its email confirmation link is clicked. Links are consumed via POST from a confirmation page so email security scanners can't trigger them. Submissions are rate-limited per IP and per email (hashes only are stored).
3. **Matching** (`lib/matching.ts`): batch, not real-time. Hard filters first (mutual `contact_visible` for people; role/seniority compatibility for companies; students/career-switchers only; **companies must have confirmed role data** — sponsors without listed roles stay in the directory but are never "matched"), then cosine similarity over locally computed sentence embeddings, then explanation generation for candidates above the threshold. Display percentages use a piecewise-linear calibration of cosine (monotonic — ranking unchanged) so a strong match reads as ~75-95%; the cut is `MATCH_THRESHOLD_PERCENT` (default 75, ≈ the empirically-tuned cosine cutoff on the real GHC 26 catalog). Four sections with per-match percentages: **Attendees, Speakers, Sessions, Companies** — speaker vs. session matches are distinct. Embedding texts deliberately contain no shared boilerplate and skip empty labels — identical phrases in every profile inflate similarity uniformly and drown the signal.
4. **Match page access**: no accounts or passwords anywhere. After verifying, an attendee lands on `/matches/<secret-token>`; the link is the key. Matches are lazily recomputed when viewed if stale (>15 min), so new listings show up without a standing batch scheduler.
5. **Directory** (`/directory/...`): the full, unfiltered listings — speakers & sessions, companies, attendees (only those who opted into visibility) — searchable and filterable by tag, independent of matches. Primary nav item.
6. **Weekly data sync** (`lib/sync.ts`): pulls the official GHC catalog from the RainFocus API that powers ghc.anitab.org/session-catalog — all three content types: the full accepted-**speaker** list (~780 for GHC 26, including their session titles before those sessions are published), published **sessions** (with abstracts), and the **exhibitor** list (~80 companies). Everything merges by stable external ID (name-match fallback) without clobbering human-entered fields, then matching re-runs. The API ignores pagination offsets and caps responses at 50 items, so the fetcher walks full-text search prefixes recursively until coverage matches the server-reported totals. Scheduled three ways (all idempotent): a GitHub Actions cron (`.github/workflows/weekly-sync.yml`, Mondays — the reliable one, since free-tier hosts sleep), an in-process weekly check (`instrumentation.ts`) for always-on hosts, and on demand via `/admin` or `npm run sync`.
7. **Privacy enforcement is server-side** (`lib/publicShape.ts`): `real_email` and access tokens are never copied into any API/page output for other users — a leak would require bypassing that one module. **Attendee questionnaire answers are fully private**: other users see only name + role type + LinkedIn; answers feed the matching engine and nothing else, and match explanations reference only interests the two matched people *share*. Each attendee views and edits their own answers at `/me/<token>` (email not editable — it's the verified identity). Rate-limit logs store SHA-256 hashes, never raw emails/IPs. Attendees can self-delete instantly from their match page, or request a deletion link by email at `/delete-my-data` (response doesn't reveal whether the email exists).

## Model & cost choices (spec §9 — deliberately not defaulting to Anthropic)

| Component | Choice | Cost | Why |
|---|---|---|---|
| Embeddings | `all-MiniLM-L6-v2` via transformers.js, running locally in the Node process | **$0** | Standard small sentence-embedding baseline; at hundreds–low-thousands of short profiles, quality is more than sufficient and there are no accounts, keys, or rate limits. Paid alternatives (OpenAI `text-embedding-3-small` ≈ $0.02/1M tokens) would also be near-free but add an account + key for no quality gain at this scale. |
| Similarity search | Brute-force cosine in memory | $0 | ~1–2k vectors × 384 dims is a few milliseconds; a vector DB would be pure operational overhead. |
| Explanations | Templated text from tag overlap + gap analysis (default); optional polish via Groq `llama-3.1-8b-instant` if `GROQ_API_KEY` is set | **$0** either way | The simpler explanation types read fine templated. Groq's free tier (14,400 requests/day) covers a few thousand generations per event; explanations are only generated for above-threshold matches, keeping usage proportional to shortlist size. |

**Estimated cost at expected scale: $0/month for compute + models.** The only potentially paid pieces are hosting and a domain (below).

## Free tiers & student discounts (spec §10)

| Need | Recommended | Notes |
|---|---|---|
| Email | **Resend free tier** — 3,000/month, 100/day | Enough for ~1–2k verifications/event. No card required. |
| Hosting | **Render free tier** (or Fly.io) | This app needs a long-running Node server (local embedding model + in-process scheduler), so serverless (Vercel) is a poor fit without re-architecting. Render free spins down when idle (first request after idle is slow); the **GitHub Student Developer Pack** includes DigitalOcean credit ($200) or Heroku credit if you want an always-on box. |
| Database | **Neon free tier Postgres** (chosen) | 0.5 GB storage, autosuspends when idle — plenty for this data volume even at a few thousand users/day. Chosen over SQLite because the target hosts' free tiers have no persistent disk. Local dev uses Homebrew postgresql@17. |
| Domain | **Namecheap via GitHub Student Pack** — free `.me` for a year; **Name.com** also gives a free domain in the pack | Requires GitHub student verification (renew yearly via education.github.com re-verification). |
| LLM (optional) | **Groq free tier** | Only if you want LLM-polished blurbs; app is fully functional without it. |

## Production checklist

1. Copy `.env.example` → `.env`; set a strong `ADMIN_TOKEN`, your `APP_BASE_URL`, `RESEND_API_KEY`, and the Neon `DATABASE_URL` (`postgresql://...neon.tech/...?sslmode=require`).
2. `npx prisma migrate deploy && npm run build && npm start` on the host.
3. Serve over HTTPS (Render/Fly terminate TLS for you).
4. Seed real data: `npm run sync` (note: the GHC 2026 catalog currently lists only the opening plenary; the weekly sync will pick up sessions as AnitaB publishes them).
5. Tune `MATCH_THRESHOLD_PERCENT` once real data exists (35 is a sensible starting point for MiniLM cosine × 100).

## Notable judgment calls (spec §13)

- **No accounts/passwords.** Emailed magic links are the only identity mechanism — right-sized for a one-event community tool, and removes a whole class of security work. Consequence: anyone with a match-page URL can see that page, so the URL itself is the secret (communicated on the page).
- **Scraped speakers are visible without email verification.** §6's verification gate applies to *self-added* entries; catalog data is already public program information, and gating it would leave the directory empty. Scraped listings show no LinkedIn until claimed (the catalog doesn't provide one; LinkedIn's "required" status is enforced for all human-submitted entries).
- **Speaker↔session normalization.** The spec's Speaker schema embeds one session, but §12 requires distinct speaker- and session-level matches and multiple sessions per speaker, so sessions are a separate table.
- **Attendee re-submission with the same email updates in place** (and re-requires verification) rather than erroring or duplicating.
- **Sessions with no named speaker are skipped** during sync — there is nothing to attach or match against.
- **Prisma 6 over Prisma 7**: v7 introduced a driver-adapter config rework mid-build; v6 is the stable, boring choice.
- **Match % = cosine × 100.** Honest and monotonic; not calibrated probability. The threshold, not the formula, is the tuning knob.

## Flagged for a human decision (spec §13)

- **Scraping legality/ToS**: the sync uses the same public API the official catalog page calls from every visitor's browser, at low volume (weekly). That's defensible for a community tool, but AnitaB's terms of use haven't been reviewed by a lawyer — if they object, disable via `DISABLE_SYNC_SCHEDULER=1` and rely on self-registration.
- **Publishing scraped names**: speakers appear in the directory before they've consented (mitigated: claim flow + deletion + admin moderation). If someone objects, delete their listing from `/admin`.
- **Minors**: GHC has student attendees who may be under 18; this app collects names/emails/LinkedIn without an age gate. Worth a look if this goes beyond a small community deployment.

## Scripts

- `npm run dev` / `build` / `start` — the usual
- `npm run sync` — pull GHC catalog now (for external cron: weekly)
- `npm run typecheck` / `npm run lint`
- `npm run e2e` — end-to-end suite against a locally running server (signup, verification, card sharing, privacy invariants); cleans up after itself
- `npx prisma studio` — browse the database
