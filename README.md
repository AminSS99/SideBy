<p align="center">
  <img src="frontend/public/icon-512.png" alt="SideBy logo" width="120"/>
</p>

<h1 align="center">SideBy</h1>

<p align="center">
  <strong>Source-backed AI comparisons.</strong><br/>
  Ask "React vs Vue" and get a verdict where every claim links to the page it came from.
</p>

<p align="center">
  <a href="https://sideby-kappa.vercel.app"><strong>Live demo</strong></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#environment-variables">Environment</a> ·
  <a href="SECURITY.md">Security</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"/>
  <img src="https://img.shields.io/badge/TypeScript-5.5+-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5.5+"/>
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black" alt="React 18"/>
  <img src="https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white" alt="Vite 6"/>
  <img src="https://img.shields.io/badge/Postgres-Neon-4169E1?logo=postgresql&logoColor=white" alt="Neon Postgres"/>
</p>

---

## What is SideBy?

SideBy turns a comparison question into a cited, scored research report. Enter a query such as **"React vs Vue"** or **"Stripe vs Dodo for SaaS payments"**, and SideBy:

1. Parses the query into entities, dimensions, and a category
2. Searches the web for sources
3. Extracts the content of those pages
4. Generates dimensions suited to the category
5. Extracts facts, de-duplicated by SHA-256 and embedded for search
6. Scores each entity on each dimension
7. Writes a verdict that points back to the facts and sources behind it

Generic chatbots answer from memory. SideBy shows the sources it used for every fact it reports.

---

## Features

- **Eight-step research pipeline** with per-job guardrails: $0.50 cost cap, 5-minute time limit, 12 searches, and 10 AI calls
- **Source-backed results**: every stored fact keeps the URL it was extracted from
- **Category taxonomy**: software, developer tools, AI tools, products, companies, and more, each with its own dimensions and search rules (`frontend/src/lib/comparisonTaxonomy.ts`)
- **Follow-up questions** answered by vector search over the facts already gathered
- **Refresh** a comparison to re-run research on the same query
- **Public and private sharing** of comparisons
- **Knowledge base** for uploaded documents, with semantic search
- **Export** comparisons as Markdown or JSON
- **Daily usage limits** enforced in Redis, returning `429` with `Retry-After`
- **Analytics and errors**: PostHog and Sentry

---

## Architecture

```mermaid
flowchart LR
  Q[Query] --> P[1 Parse]
  P --> S[2 Search · Tavily]
  S --> E[3 Extract · Firecrawl]
  E --> D[4 Dimensions]
  D --> F[5 Facts · embeddings + dedup]
  F --> SC[6 Score per dimension]
  SC --> V[7 Verdict]
  V --> R[8 Result JSON]
```

Each job retries up to two times with exponential backoff (1 s, then 2 s), tracked in `comparisons.retry_count`.

| Layer | Technology |
|-------|------------|
| **Frontend** | Vite 6, React 18, TypeScript, Tailwind CSS, shadcn/ui, Framer Motion, GSAP |
| **API** | Vercel Functions on Node.js, `frontend/api/` |
| **Auth** | Clerk (users, organizations, memberships, webhooks) |
| **Database** | Neon Postgres with Drizzle ORM |
| **Cache and limits** | Upstash Redis |
| **AI** | Comparison pipeline: DeepSeek (primary), with Azure OpenAI and OpenRouter as fallbacks. Chat and extraction also accept OpenAI, Anthropic, and Gemini through `frontend/api/_lib/llm.ts` |
| **Search** | Tavily |
| **Extraction** | Firecrawl |
| **Embeddings** | OpenAI `text-embedding-3-small` |
| **Files** | Vercel Blob |
| **Analytics / errors** | PostHog / Sentry |

### Repository layout

```
frontend/
├── src/           React app: pages, components, contexts, lib, db (Drizzle schema)
├── api/           Vercel Functions
│   ├── [...path].ts   catch-all router
│   ├── _routes/       route handlers
│   └── _lib/          shared code: job-engine.ts (pipeline), followup-engine.ts,
│                      refresh-engine.ts, export-engine.ts, rate-limit.ts,
│                      route-guard.ts, providers/
├── drizzle/       migrations
├── scripts/       seed, smoke test, Neon migration and check scripts
├── e2e/           Playwright tests
└── vercel.json    security headers and rewrites
backend/           legacy Spring Boot service (transitional)
```

---

## Quick start

### Prerequisites

- Node.js 20 or newer (CI runs Node 24)
- pnpm 10 (the repository pins `pnpm@10.33.0`)
- A [Neon](https://neon.tech) Postgres database
- An [Upstash](https://upstash.com) Redis database with its REST URL and token
- A [Clerk](https://clerk.com) application
- API keys for DeepSeek, Tavily, Firecrawl, and OpenAI (embeddings)

### 1. Clone and install

```bash
git clone https://github.com/AminSS99/SideBy.git
cd SideBy/frontend
pnpm install --frozen-lockfile
```

### 2. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in the values listed under [Environment variables](#environment-variables). Keep `.env.local` out of version control; the repository already ignores it.

### 3. Set up the database

```bash
pnpm db:push
```

Use `pnpm db:generate` and `pnpm db:migrate` if you prefer versioned migrations.

### 4. Run locally

```bash
# Terminal 1: frontend on http://localhost:5173
pnpm dev

# Terminal 2: API functions on http://localhost:3000
npx vercel dev
```

`pnpm dev` proxies `/api` requests to `http://localhost:3000`, where `vercel dev` serves the Vercel Functions.

---

## Scripts

All scripts run from `frontend/`.

| Command | What it does |
|---------|--------------|
| `pnpm dev` | Vite dev server on port 5173 |
| `pnpm build` | Sitemap and SEO validation, production build, homepage generation, HTML verification |
| `pnpm preview` | Serves the production build locally |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | Type-checks the app and the API |
| `pnpm test` | Unit tests with Vitest |
| `pnpm test:e2e` | Builds with test auth enabled, then runs Playwright |
| `pnpm db:generate` | Generates Drizzle migrations from the schema |
| `pnpm db:push` | Pushes the schema to `DATABASE_URL` |
| `pnpm db:migrate` | Applies Drizzle migrations |
| `pnpm db:studio` | Opens Drizzle Studio |
| `pnpm db:seed` | Runs the seed script |
| `pnpm db:neon:migrate` / `pnpm db:neon:check` | Neon migration and check scripts |

---

## Environment variables

The full list, with placeholder values, is in [`frontend/.env.example`](frontend/.env.example). Copy it to `.env.local` and fill in only what you use.

**Required to run the core app**

| Variable | Purpose |
|----------|---------|
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk publishable key (public, used in the browser) |
| `CLERK_SECRET_KEY` | Clerk secret key (server only) |
| `CLERK_WEBHOOK_SECRET` | Verifies Clerk webhook deliveries |
| `DATABASE_URL` | Neon Postgres connection string |
| `REDIS_URL` | Upstash Redis REST URL |
| `REDIS_TOKEN` | Upstash Redis REST token |
| `DEEPSEEK_API_KEY` | Language model (DeepSeek by default; any one configured provider is enough) |
| `TAVILY_API_KEY` | Web search |
| `FIRECRAWL_API_KEY` | Page extraction |
| `OPENAI_API_KEY` | Embeddings (`text-embedding-3-small`) |

**Optional**

| Variable | Purpose |
|----------|---------|
| `AI_PRIMARY_PROVIDER` | Preferred comparison-pipeline provider: `deepseek`, `azure`, or `openrouter` |
| `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_ENDPOINT` | Azure OpenAI provider for the comparison pipeline |
| `OPENROUTER_API_KEY` | OpenRouter provider for the comparison pipeline |
| `ANTHROPIC_API_KEY` | Anthropic, for chat and extraction only |
| `GEMINI_API_KEY` | Gemini, for chat and extraction only |
| `MAX_AI_CALLS` | Per-job AI call cap |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob storage for knowledge-base uploads |
| `VITE_POSTHOG_KEY`, `VITE_POSTHOG_HOST` | Client analytics |
| `VITE_SENTRY_DSN`, `SENTRY_DSN` | Error tracking |
| `RESEND_API_KEY` | Transactional email |
| `CRON_SECRET` | Authenticates scheduled job endpoints |
| `CLERK_AUTHORIZED_PARTIES` | Comma-separated origins allowed for Clerk sessions |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `VITE_VAPID_PUBLIC_KEY` | Web push notifications |
| `FREE_COMPARISONS_PER_DAY`, `FREE_FOLLOWUPS_PER_DAY`, `FREE_REFRESHES_PER_DAY`, `FREE_EXPORTS_PER_DAY` | Free-plan daily limits (defaults 5, 10, 3, 10) |

> **Never put a secret in a `VITE_` variable.** Vite compiles `VITE_*` values into the browser bundle, so anyone can read them. Keep provider keys and database credentials in server-side variables only.

---

## Deployment

### Vercel

1. Import the repository into Vercel.
2. Set the **Root Directory** to `frontend`.
3. Add the variables from `frontend/.env.example` in the project settings.
4. Deploy.

`frontend/vercel.json` sets the security headers (including Content Security Policy and HSTS) and the API and SPA rewrites.

### Docker

`frontend/Dockerfile` builds the static frontend and serves it with nginx on port 5173.

---

## API

All API routes are served by `frontend/api/[...path].ts`, which dispatches to handlers in `frontend/api/_routes/`. Route groups include:

| Area | Routes |
|------|--------|
| Comparisons | `comparisons/`, `jobs/`, `comparison-templates.ts`, `decision-matrices.ts` |
| Workspaces and library | `workspace.ts`, `library.ts`, `collections.ts`, `public-collections.ts`, `prompts.ts`, `watchlists.ts`, `price-alerts.ts` |
| Knowledge base | `knowledge.ts` |
| Account and usage | `account.ts`, `usage.ts`, `settings.ts`, `api-keys/`, `team.ts` |
| Billing and notifications | `billing/`, `push/`, `notifications.ts`, `webhooks/` |
| Versioned API | `v1/` |
| Health | `health/` |

Authenticated routes call `requireAuth()`. Expensive routes apply rate limits.

---

## Testing

```bash
cd frontend
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
```

CI (`.github/workflows/ci.yml`) runs typecheck, lint, tests, build, and the Playwright suite.

---

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Short version:

```bash
git checkout -b feat/your-change
# make the change, then run the checks above
git commit -m "feat: your change"
git push origin feat/your-change
# open a pull request
```

---

## Security

- Authentication through Clerk; API routes require a verified session
- Ownership checks on comparison, workspace, and team routes
- Rate limits and daily quotas on expensive endpoints
- Content Security Policy and security headers in `frontend/vercel.json`
- Clerk and Slack webhook signature verification
- Provider API keys are used only on the server

To report a vulnerability, follow [SECURITY.md](SECURITY.md). Please do not open a public issue for security problems.

---

## License

SideBy is released under the [MIT License](LICENSE).

---

## Roadmap

- [x] Core comparison pipeline
- [x] Source-backed research
- [x] Category taxonomy
- [x] Public and private sharing
- [x] Knowledge base
- [x] Rate limiting and usage tracking
- [ ] Verify the central SnapSolve/Dodo checkout, entitlement, and cancellation flow end to end
- [ ] Pro plan features
- [ ] Multi-entity comparisons (3 or more)
- [ ] Team collaboration
- [ ] API for third-party integrations

Longer-term plans live in [SNAPSOLVE_MASTER_PLAN.md](SNAPSOLVE_MASTER_PLAN.md).

---

## Community

- **Issues:** [GitHub Issues](https://github.com/AminSS99/SideBy/issues)
- **Website:** [snapsolve.ink](https://snapsolve.ink)
- **Live demo:** [sideby-kappa.vercel.app](https://sideby-kappa.vercel.app)

<p align="center">
  <strong>Made with ❤️ by the SnapSolve team</strong><br/>
  <a href="https://snapsolve.ink">snapsolve.ink</a>
</p>
