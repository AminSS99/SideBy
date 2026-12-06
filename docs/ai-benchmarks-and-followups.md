# AI benchmarks and contextual follow-up comparisons

Implementation date: 2026-12-03. Status: implemented; final verification recorded below. Code remains in the existing shared working tree. No deployment performed. Artificial Analysis authenticated retrieval awaits a server key.

## Intended result

People comparing AI models should see measured differences from Artificial Analysis, Design Arena and Vals AI, with interactive charts, original units, exact model identities and source links. People comparing any topic should discover useful adjacent decisions, such as the cities associated with two universities. Unavailable evidence must remain unavailable.

## Existing integration points

- `api/_lib/search.ts:searchEntitySources` already budgets four searches per entity. Prioritize three benchmark providers plus vendor documentation for `ai_tool`, keeping that budget.
- `api/_lib/job-engine.ts:runFactStep` extracts cited facts; `buildResultJson` and the final job step persist results and version history. Add benchmark-specific fact instructions and persist validated provider measurements in the existing result JSON.
- `src/pages/app/ComparisonDetailPage.tsx` has distinct narrow and wide layouts. Add a benchmark panel near the main decision content in both, with an accessible chart and full measurement table.
- `api/_routes/comparisons/[id]/related.ts` and `Studio/RelatedComparisonsPanel.tsx` already list saved reports. Extend with grounded contextual suggestions, while preserving that list.
- Existing comparison creation handles authentication, validation, quotas and credits. Suggestions should prefill that flow, with no mutation from a GET or navigation.

## Ordered implementation and acceptance

1. Verify actual provider access and formats. Implement bounded HTTP adapters and shared strict observations. Every plotted measurement must include provider, model identity, metric, units, source URL and fetch timestamp. Keep evaluation date/version/cohort when available. Missing dates stay unknown. Reject malformed, ambiguous or incompatible data.
2. Integrate AI research queries and persist benchmark snapshots. New reports and versions retain their measurements; older reports can request the authorized benchmark endpoint. Official product docs remain necessary for privacy, subscription features and limits. A model benchmark must not silently become a chatbot subscription score.
3. Build the benchmark visual panel using existing dark/yellow tokens, typography, accessible native controls and reduced-motion behavior. Pair only the same metric, provider, units and test version/cohort. Show one-sided results without an invented counterpart. Keep a table and citations available without hover or color dependence.
4. Add deterministic contextual suggestions derived from persisted comparison facts. Assert a named university/city relationship only with cited evidence. Otherwise offer relevant refinements of the original pair. Display why each suggestion matters and open the normal comparison composer for review.
5. Finish migration 021 and existing timeline contrast issues. Apply only the additive pending migration after verifying prerequisites and checksum history, then inspect resulting schema. Preserve unrelated workspace changes.
6. Run unit/API tests, typecheck, lint, build and browser checks. Inspect narrow (390px) and wide (1440px) screenshots, keyboard controls, missing-data states and primary comparison navigation. Run WebKit checks for the new flow.

## Data and cost rules

The three requested providers are primary evaluation sources; coverage depends on the provider and exact model. There is no promise that an arbitrary model or chatbot has 99% coverage. Do not average providers' distinct benchmarks, infer unreported measurements, convert Elo to percentages, or equate chatbot plans with underlying models. Public leaderboard formats can change; parser failures must be explicit and leave research usable. Provider HTTP requests use existing caching; suggestions use no AI tokens. Credentials remain server-only.

## Verification record

- Full unit/API/component suite: **792 tests passed across 108 files**. Full frontend/API typecheck and ESLint passed after the review corrections.
- Final combined browser run: **120 checks passed** across Chromium, mobile Chromium and WebKit, covering benchmark charts, the existing Research Studio/pages, accessibility and contrast. Production-shaped E2E build passed; the regular production build is generated afterward so test auth is not left enabled in the distributable.
- Live runtime retrieval verified for Design Arena and Vals AI. Their structured provider data supplied real, exact-model numeric observations. Artificial Analysis's current official OpenAPI and unauthenticated 401 response were verified; a missing key produces explicit unavailability. The private credential request received no key.
- New browser spec `frontend/e2e/ai-benchmarks.spec.ts`: 18 checks passed on Chromium, mobile Chromium, and WebKit at 390 and 1440 CSS pixels. Saved reports make no fresh provider request; older reports call the authenticated endpoint. Tests cover metric switching, lower-is-better, actual zero-width bars for zero values, cited measurement tables, public snapshots, no page overflow, and axe accessibility. Screenshots inspected at both widths. The cramped narrow metric selector found during inspection was fixed.
- Existing Studio/accessibility/contrast regression: 34 Chromium checks passed. The dashboard's earlier hour-label contrast and keyboard-scroll failures are fixed; its focused accessibility test also passed on all three browser projects.
- Contextual follow-up cards: browser inspection at 390/1440, public and authenticated views, keyboard navigation, exact composer prefill, no creation on navigation, and the normal create endpoint's 429 feedback. These flows used mocked application APIs. Runtime relationship suggestions derive immediately from the viewed persisted snapshot, including historical reports, independently of saved-match lookup.
- Atomic fact labels are now retained by the structured fact schema, normalized fact row, and result JSON. An integration test passes source-grounded campus facts through `buildResultJson`, JSON serialization and `deriveContextualSuggestions` to verify the resulting Cambridge/Oxford city comparison. Broad fallback prompts remain available without city evidence.
- Independent review found and resolved two material issues: AI evidence packets now preserve `sourceUpdatedAt` and leave `evaluatedAt` null; extraction selection explicitly reserves complementary product documentation for both models even when all higher-ranked results are benchmark pages. Focused regression tests cover the raw date fields and source selection with and without structured provider packets.
- A combined Safari contrast run exposed an intermittent selected-day background issue in the dashboard timeline. The selected day now owns its opaque background rather than relying on a separate moving highlight; active text contrast no longer depends on that animation's paint state.
- Migration 021 applied to the configured production database and schema verified; details are in `docs/research-workspace-expansion.md`. These two additions require no further tables: benchmark snapshots use existing comparison/version JSON; suggestions derive from existing saved results.
- No live paid AI research job, production UI deployment, real iPhone hardware, or installed-PWA device flow was exercised in this pass. Provider fixtures and synthetic UI measurements stay in test files and are never runtime fallback data.

## Operations

- Configure optional server-only `ARTIFICIAL_ANALYSIS_API_KEY` using `frontend/.env.example`; Design Arena/Vals need no key. See `frontend/api/_lib/ai-benchmarks/README.md` for actual verified endpoints, schemas and limits.
- Successful public provider snapshots cache for 12 hours in existing Redis, with a bounded process cache and no private comparison data in shared cache. Key absence causes no upstream AA request. Requests are fixed-target, timeout/body bounded; upstream failures preserve usable research and source links.
- AI research keeps four search queries per entity: one per requested evaluator and one for official product documentation. Structured provider measurements bypass duplicate Firecrawl scraping and use the existing fact/scoring/verdict calls; no additional AI call is introduced.
- Comparison snapshots preserve raw provider values, exact names, units, source dates, retrieval dates, versions and cohorts. Public publication reconstructs a validated measurement allowlist and omits stored provider error prose. Vals's published dataset-update date is labelled **Source updated**, not presented as an individual model evaluation date.
- No benchmark API deployment or external dashboard settings were changed. Existing workspace edits and staged changes were preserved.

## API and persistence

- `GET /api/comparisons/:id/benchmarks`: authenticated, comparison-authorized, private/no-store. Returns `{ comparisonId, entities, comparableMetrics, providers, warnings }`. Validated stored snapshots take precedence over fresh provider loading. Incomplete jobs return 409; inaccessible comparisons return 404 before any provider request.
- `GET /api/comparisons/:id/related`: preserves `mine` and `public` matches and adds `suggestions`. Each suggestion includes stable ID, query, entities, context, category, focus, rationale, relation type and cited evidence. The web UI also derives the same prompts immediately from the currently viewed result.
- New completed AI jobs store `result.benchmarks` in the existing `comparisons.result` and `comparison_versions.result` JSON. Each observation preserves provider, exact model name/ID, metric, raw finite value, unit, direction, source URL, source/update date, retrieval date, test version, cohort, methodology and provenance. The public projection validates and rebuilds this optional field.
- The structured fact output now accepts an optional atomic `label`; the existing `comparison_facts.label` column and comparison JSON preserve it. This enables explicit campus-city/plan/provider relationships without a new table or column. Missing labels keep the prior dimension-label fallback.
