# SideBy Cloudflare Cron Worker (`sideby-cron-worker`)

Vercel Hobby restricts cron schedules in `vercel.json` to once per day (`0 0 * * *`). This lightweight Cloudflare Worker runs on the free tier and triggers SideBy's background job endpoints without resetting the database idle timer every two minutes:

- **Every 15 minutes (`*/15 * * * *`)**: `POST https://sideby.ink/api/jobs/drain` — reclaims timed-out/orphaned comparison runs and drains queued comparisons.
- **Every 15 minutes (`*/15 * * * *`)**: `POST https://sideby.ink/api/jobs/engagement` — push engagement cycle (welcome/suggestion/win-back nudges, "comparison is waiting" reminders).
- **Every hour (`0 * * * *`)**: `POST https://sideby.ink/api/watchlists-run` — executes due watchlist refreshes.

During ordinary use, comparison submission, retries and in-flight reads still initiate processing or recovery. Unattended recovery is checked every 15 minutes, after a crashed job becomes stale. This leaves room for Neon scale-to-zero with its default five-minute idle timeout when nothing else is using the database. Repo edits do not change the live Cloudflare schedule; verify the configured triggers after an authorized rollout.

## Deploy

```bash
cd workers/sideby-cron

# 1. Authenticate Wrangler (once)
wrangler login

# 2. Store the same CRON_SECRET configured in Vercel
wrangler secret put CRON_SECRET

# 3. Deploy the Worker + Cron Triggers
wrangler deploy
```

## Endpoints

- `GET /health` — Returns `{ ok: true, worker: "sideby-cron-worker", secretConfigured: true }`
- `POST /trigger` (requires `Authorization: Bearer <CRON_SECRET>`) — Immediately invokes `/api/jobs/drain` (`?job=watchlists` → `/api/watchlists-run`, `?job=engagement` → `/api/jobs/engagement`).
