# Research Workspace Expansion — implementation tracker

Status: **built and verified locally, not committed, not deployed. Migration 021 applied to the configured production database on 2026-12-03.**
Date: 2026-12-02; follow-up verification and additions: 2026-12-03

## Principles held

- **No fabrication.** Every derived number comes from facts, scores and sources already stored on the comparison. Missing data is shown as "Not available". Currencies are never converted. Prices are only used when a currency is explicit.
- **Transparent basis.** Each item is labelled *Cited fact*, *Corroborated*, *Computed*, *AI-written*, *Conflicting* or *Not available* (`BasisBadge`).
- **No new paid services.** The insights engine is pure TypeScript (`src/lib/insights`), shared by the API and the client, with zero AI calls. PDF uses the browser's print dialog. Charts use the existing recharts. Alerts run on the existing daily Hobby cron.
- **Existing systems kept.** This work reuses billing, AI credits, Clerk, the publish gate (`projectPublicResult` + `assessPublishEligibility`), web push, and the SnapSolve outbox (`sideby.decision.saved`).
- **Existing features not duplicated.** It does not rebuild these, which already exist: CSV/print export, SSE chat streaming, model selection, DecisionMatrixPanel weights, EvidenceGapPanel, watchlists, team notes, publish, version history.

## Features (35)

| # | Feature | Where |
|---|---------|-------|
| 1 | Deterministic insights engine (zero AI cost) | `src/lib/insights/*` |
| 2 | Spec extraction with unit normalization and ambiguity guards | `specs.ts` |
| 3 | Interactive spec sheet: filter, differences-only, measured-only, gap sort, bars | `Studio/SpecSheet.tsx` |
| 4 | Cited price extraction (currency, period, per-seat, free tier) | `pricing.ts` |
| 5 | Value-for-money index | `ValueAnalysis.tsx` |
| 6 | Total cost of ownership calculator (years, seats) | `ValueAnalysis.tsx` |
| 7 | Evidence-backed pros and cons (≥5% measured gap or cited category win) | `proscons.ts`, `ProsConsView.tsx` |
| 8 | Source credibility scoring (tier, HTTPS, age, extraction, corroboration) | `credibility.ts`, `TrustView.tsx` |
| 9 | Cross-source fact verification (corroborated / conflicting / single / unsourced) | `verification.ts` |
| 10 | Decision confidence gauge with factor breakdown | `ranking.ts`, `TrustView.tsx` |
| 11 | Transparency ledger (cited / corroborated / AI-written / gaps / contradictions) | `transparency.ts` |
| 12 | Citation export: APA, MLA, Chicago, BibTeX, RIS, Markdown (copy or download) | `citations.ts` |
| 13 | Fact flagging for team review (outdated / incorrect / unsupported) | `comparisons/[id]/fact-flags` |
| 14 | Personal weighted ranking with live sliders | `PersonalFit.tsx` |
| 15 | Sensitivity analysis (which weight flips the winner) | `rankEntities.flipCriterion` |
| 16 | Budget and must-have constrained recommendation with reasons and caveats | `recommend.ts` |
| 17 | Priority profiles (CRUD, default auto-applied) | `/api/priority-profiles`, `/app/preferences` |
| 18 | Research preferences (currency, persona, units, TCO defaults, alert auto-check) | `/api/preferences` |
| 19 | Collections (CRUD, add/remove from comparison header) | `/api/collections`, `AddToCollectionButton` |
| 20 | Collection leaderboard (multi-product Bradley–Terry ranking) | `leaderboard.ts` |
| 21 | Public shareable collection pages (publish-gated; notes stripped) | `/collections/:slug` |
| 22 | 8 built-in comparison templates | `src/lib/comparisonTemplates.ts` |
| 23 | User templates, optionally shared with a workspace, with usage counts | `/api/comparison-templates`, `/app/templates` |
| 24 | Research library: search, filters, facets, sort, paging (URL-shareable) | `/api/library`, `/app/library` |
| 25 | Price alerts (below / above / any change; pause, resume, delete) | `/api/price-alerts`, `PriceAlertPanel` |
| 26 | Alert evaluation on page view and on the daily cron | `price-alerts.ts`, `watchlists-run.ts` |
| 27 | Cited price history chart across research versions | `comparisons/[id]/price-history` |
| 28 | Notification inbox and header bell, plus web push for price alerts | `/api/notifications`, `NotificationBell` |
| 29 | Team voting with rationale and live tally | `comparisons/[id]/votes` |
| 30 | Finalize team decision → decision note + SnapSolve sync | `votes/finalize` |
| 31 | Team activity timeline (notes, votes, flags, versions) | `comparisons/[id]/activity` |
| 32 | Related comparisons (own + published) | `comparisons/[id]/related` |
| 33 | AI usage ledger (cost per day, per category, top runs, cache reuse) | `/api/ai-ledger`, `/app/credits` |
| 34 | Printable decision report / Save as PDF | `/app/comparisons/:id/report` |
| 35 | Price alerts management page | `/app/alerts` |

## API endpoints (all through `api/[...path].ts`)

The routes use the following guards:
- `requireAuth` gives CSRF protection and a mutation burst limit.
- Zod validates every body, returning 400 with the failing path.
- Malformed UUIDs return 404.
- 5xx messages are sanitized.

- `GET/POST /api/collections`, `GET/PATCH/DELETE /api/collections/:id`, `POST/DELETE /api/collections/:id/items`
- `GET /api/public/collections/:slug`: IP rate-limited, `no-store`, public gate per item
- `GET/POST /api/priority-profiles`, `PATCH/DELETE /api/priority-profiles/:id`
- `GET/POST /api/comparison-templates`, `PATCH/DELETE /:id`, `POST /:id/use`
- `GET/POST /api/price-alerts`, `PATCH/DELETE /:id`, `POST /api/price-alerts/evaluate?comparisonId=`
- `GET /api/notifications`, `PATCH/DELETE /:id`, `POST /api/notifications/read-all`
- `GET/PUT /api/preferences`, `GET /api/ai-ledger?days=`, `GET /api/library`
- `GET/PUT/DELETE /api/comparisons/:id/votes`, `POST /api/comparisons/:id/votes/finalize`
- `GET/POST/PATCH/DELETE /api/comparisons/:id/fact-flags`
- `GET /api/comparisons/:id/{insights,related,activity,price-history}`

Authorization: member-only data uses `canAccessComparisonAsMember`. Moderation uses `canMutateComparison`. Collections are owner-scoped. Templates are owner-scoped or shared through workspace membership.

## Database

The migration file is `neon/migrations/021_research_workspace_expansion.sql`, mirrored in `src/db/schema.ts`. It adds these tables:
- `collections`
- `collection_items`
- `priority_profiles`
- `comparison_templates`
- `comparison_votes`
- `fact_flags`
- `price_alerts`
- `notifications`

They use check constraints, partial unique indexes (one default profile, one open flag per user and fact, notification dedupe) and cascade deletes. **Migration 021 was applied on 2026-12-03 at 13:42:39 UTC to the existing configured production database**, using only the exported `applyMigration` helper in `scripts/neon-migrate.ts` (22 statements plus its ledger write in one transaction). Migrations 001–020 were already applied with matching checksums; all eight new tables were absent before application. Read-only verification confirmed all eight tables, 18 validated check constraints, 14 foreign keys, eight primary keys, all 14 explicit indexes and their six partial predicates. Ledger SHA-256: `37cbdb3a555ee5e557bd6ae85fd2331ae81caf71c7d2e1dd80be60ba5bec6f11`. No migration SQL changes or unrelated database mutations were made.

## Testing

- Original expansion unit coverage: insights engine (27), API helpers and routes (26), Studio components (8). With the subsequent benchmark and contextual-suggestion additions, the full suite passes **792 tests across 108 files**.
- E2E: `e2e/research-studio.spec.ts` covers 72 checks across Chromium, iPhone (WebKit) and Pixel, at 390 and 1440 px. It covers the Studio tabs, profile switching, team and alerts panels, the inbox, all 8 new pages, and no horizontal scroll. It needs a build with `VITE_ENABLE_TEST_AUTH=true`.
- Accessibility: comparison-page and dashboard checks pass. The timeline hour labels now use `text-white/55`, and the scrollable day panel has a keyboard focus target and visible focus ring. The original contrast and keyboard-scroll failures were reproduced, fixed and verified on Chromium, WebKit and mobile Chromium. The combined existing Studio/accessibility/contrast Chromium run passed all 34 checks.
- Final December 3 combined run: **120 browser checks passed** across Chromium, mobile Chromium and WebKit, including the new benchmark flow and the existing Studio/accessibility/contrast checks. Selected calendar days own an opaque background to keep contrast independent of animation paint timing.
- `pnpm run typecheck`, `pnpm lint` and `pnpm run build` are clean.

## Cost and performance

- The new analysis adds no AI cost and no network round trip. It runs client-side in `useMemo` and recomputes instantly when weights change.
- Price alerts never fetch the web. They re-read cited prices after a refresh, or on a daily cron capped at 100 alerts.
- New pages are lazy-loaded routes. The notification bell polls every 2 minutes, only while the tab is visible.

## Known limits / follow-ups

- Credibility tiers now include explicit vendor/product mappings for iPhone/Mac/iPad, Pixel/Gemini, ChatGPT/GPT, Claude, Galaxy and DeepSeek. Exact vendor domains are required for those mappings; similar-looking third-party domains remain unclassified. The three independent AI evaluators are classified as expert review sources. Unknown publishers still require conservative classification.
- Price history only has points when research versions exist (after refreshes).
- `/app/credits` reports provider cost telemetry. Plan limits and checkout stay on Billing / SnapSolve.

## December 3 additions

AI benchmark source adapters, saved measurement snapshots, interactive benchmark charts/tables and grounded contextual follow-up suggestions are implemented. They reuse existing comparison JSON/version storage and the normal quota/credit-controlled comparison composer. See [AI benchmarks and contextual followups](ai-benchmarks-and-followups.md) for actual provider access, APIs, test evidence, operating limits and the remaining Artificial Analysis key requirement. Code remains uncommitted and undeployed in the existing shared workspace; migration 021 is applied.
