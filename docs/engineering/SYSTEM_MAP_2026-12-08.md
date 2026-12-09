# SideBy verified system map and bootstrap audit

**Observed:** 2026-12-08, Asia/Baku. **Work:** SIDE-3 / NEL-35. **Mode:** source audit, mocked/local checks, bounded filesystem discovery. **Not a deployment or release certification.**

## Scope and evidence rules

The owner requested understanding and persistent repository memory, five highest-impact verified gaps and one next task, not a feature implementation. Preserve local work, secrets and branches. No paid research, database mutation, dependency installation, toolchain changes, production deployment or merge was performed.

Instructions consulted: Captain CREW.md and NOTES.md, applicable ancestor/root AGENTS.md, README.md, ECOSYSTEM_LAUNCH_PLAN.md, product-program README and next-execution/release/canvas records, iOS SwiftUI product plan, execution ledger and next-builder instructions. No pre-existing `docs/engineering/PROJECT_MEMORY.md` was present in either the actual or isolated checkout. Historical test deferral is superseded for this audit by the current instruction to run safe checks.

Discovery ended at 2026-12-08 14:04 UTC by Captain instruction. The remainder is restricted to documentation finalization from evidence already collected; no further investigation/probes are part of this handoff.

Planning/quality guidance consulted: installed `implementation-planning`, `frontend-quality-review`, `design-system`, repository `posthog-security-basics` and `posthog-instrumentation`, plus the issue workflow. This was not a rendered visual-quality review. `vercel-react-best-practices` and `frontend-design` were located for future work but not applied gratuitously. Exact `webapp-testing`, `systematic-debugging` and `swiftui-expert-skill` directories were not found in the bounded installed-skill locations inspected; `swiftui-expert` and `swiftui-pro` alternatives exist. Do not claim unavailable skills were read. No browser journey, root-cause fix or native UI implementation was undertaken.

Evidence precedence: explicit owner direction → applicable instructions → actual source → dated environment-specific observations. Plans and historical check counts are not current test or deployment results.

## Baselines and preservation

| Surface | Observed identity | Meaning |
| --- | --- | --- |
| Actual web/backend | `/Users/aminsobor/Dev/SideBy`, local `main`, `5a1f4ffba3622c7343b08851a7a92ef6f34798d4` | 48 commits ahead of fetched remote main; 32 pre-existing unstaged modified paths; no staged/untracked paths before documentation |
| Isolated docs checkout | `/Users/aminsobor/.capy/worktrees/jam_01M9AYEPSRBVK4SQ4FBENBDKCG/sideby`, initially detached at `0cf6b9c8d6c260854a06f3c047544d607b55a2aa` | Same SHA returned by `git fetch origin main` and `git ls-remote origin refs/heads/main`; safe documentation PR base |
| Historical mobile | `/Users/aminsobor/Documents/antigravity/excited-volta`, clean `74552605b9856abeaa60a6dc357615ec1112a281` | Matches isolated `sideby-ios` fork point and the published historical Expo repository |
| Toolchain | Xcode 27.2, build 27B52; Apple Swift 6.4.2 | Current CLI observation, superseding the plan's historical Xcode 27.1 observation; not an app build |
| Staging / production / device / store release | Not established by this audit | No account-specific journey, provider call, migration query or signed native build was executed |

Existing dirty paths include API catch-all, env/contact/SEO, follow-up/job engines, lockfile, comparison presentation/evidence utilities, auth/API-adjacent helpers, E2E fixtures/screenshots and build info. This audit stages none of them. Original tracked-diff SHA-256 before documentation: `6ee516df4cf13f4356e56990a17c2371c49d2bc51fd080c33ffdc3da7dd7a5b9`.

**Reproducibility boundary:** all executed web checks used the actual dirty checkout, not remote main. Current local follow-up attribution, engine and UI changes are not reproducible from this docs-only PR. Findings below also identify equivalent problematic code on the PR base where verified statically; that does not turn a local test into a base-branch runtime test. Product code was not transplanted to make this branch resemble the user's local state.

## Product understanding

SideBy is a decision instrument, not a general chatbot or a guarantee of factual truth. It researches two alternatives in context, keeps sources/facts/scoring and a recommendation, and lets the user record their own choice. Primary loop:

1. Discover product/public example → compose options and context.
2. Authenticate with preserved intent → resolve authorized workspace/project.
3. Create an actual server job → observe server status and recover on revisit.
4. Read verdict/support scores, uncertainty, criteria and claim citations.
5. Save/favorite or record a separate decision → reopen history/version.
6. Ask grounded follow-ups, refresh/retry, export, or deliberately generate/share public-only material.

The PWA and future iOS app are client surfaces over the same server records. Core owns canonical ecosystem workspace mapping, billing and entitlements; SideBy owns local comparison/decision data. Shared identity does not confer permission to another product's documents.

## Repository and entrypoint map

| Layer | Entrypoints / responsibilities |
| --- | --- |
| Web shell | `frontend/src/main.tsx`, `App.tsx`: React Router, Clerk/auth, QueryClient, workspace/project providers, protected routes, error boundaries, notice/PWA UI |
| Compose/history | `components/ComparisonComposer.tsx`, `pages/app/ComparisonsPage.tsx`: context/validation, active workspace/project, create/history and opening job IDs. `useComparisonEngine.ts` is not the active route's integration; no consumer found |
| Private result | `pages/app/ComparisonDetailPage.tsx`; `components/Comparison/`, `AdaptiveCanvas/`; `src/lib/insights/`, `evidenceUtils.ts`, adaptive-canvas spec/validation |
| Public read | `pages/Compare.tsx` (`/compare/:slug`), public collections, SEO server routes; separate publication eligibility/projection |
| API dispatcher | `frontend/api/[...path].ts` → `_routes/`; Vercel Node serverless, not the legacy Java backend |
| Auth/access | `_lib/auth.ts`, `csrf.ts`, `db-auth.ts`, `comparison-access.ts`, `api-key-auth.ts`; Clerk tokens, CSRF, mutation burst protection, membership/role and API-key workspace/scope guards |
| Research/jobs | `_lib/sideby.ts`, `job-engine.ts`, `job-limits.ts`, providers, search/extract/grounding; create/reuse, DB-backed jobs and Redis coordination |
| Persistence | `src/db/index.ts` uses Neon HTTP + Drizzle; `src/db/schema.ts`; `frontend/drizzle/` and `neon/migrations/` require environment-specific migration review |
| Core bridge | `_lib/snapsolve-core.ts`, `subscription.ts`, `_routes/ecosystem-session.ts`, `workspace.ts`, billing routes and usage |
| Recovery/scheduling | `_routes/jobs/drain.ts`, `frontend/scripts/run-queue-worker.ts`, `workers/sideby-cron/` |
| PWA/observability | `src/sw.ts`, `src/lib/pwa/`, push hooks/routes; `src/lib/posthog.ts`, API analytics, Sentry scrubbers and log redaction |
| Other material | `backend/` Spring Boot, Supabase history, Chrome extension, Remotion/video and browser-phone prototypes are not evidence of a SwiftUI client or the current Vercel runtime |

### Persistence domains

`schema.ts` contains users, organizations/memberships, local workspaces/projects; comparisons (status/progress/result plus scope/provenance), versions, entities/dimensions/sources/facts/scores/verdicts/questions; AI runs/steps and usage; knowledge documents/chunks; decision matrices, notes, collections, votes; watchlists/price alerts, notifications/push, settings/API keys; Core outbox. Legacy subscription tables are not automatically a current billing authority.

Comparison IDs are server UUIDs; slugs identify public URLs, not authorization. Preserve local workspace IDs and `snapsolveWorkspaceId` separately. Snapshot JSON and normalized evidence tables are distinct persistence representations, which matters for cached-record export.

## Actual UI → API → access → storage → jobs → render trace

```mermaid
flowchart LR
  C[Composer and ComparisonsPage] --> A[POST /api/comparisons]
  A --> G[Clerk + CSRF + quota and budget guards]
  G --> W[Local workspace/project membership]
  W --> D[Comparison intent lock and persisted job]
  D --> R[Authorized reuse or research]
  R --> J[Parse / search / extract / dimensions / facts / scores / verdict]
  J --> DB[Neon evidence tables and result JSON]
  DB --> P[GET comparison status/result]
  P --> UI[Private workbench or validated adaptive canvas]
  UI --> S[Decision / follow-up / export / public snapshot]
```

### Create and recover

- Active `ComparisonsPage.tsx:405–411` posts query plus active local workspace/project IDs; history reads also carry scope. `ComparisonComposer` obtains comparison-context suggestions and preserves drafts; presentation helpers must not invent backend success.
- `_routes/comparisons/index.ts:135–211`: Zod/input secret checks, `requireAuth`, query eligibility, `withRateLimit`, global comparison budget, then `createComparisonJob(..., waitUntil)`.
- `auth.ts:28–124`: verifies Clerk session token, optional authorized-party allowlist; `requireAuth` enforces CSRF and write-burst protection. Production disables test-token bypass. Actual deployment configuration was not inspected.
- `sideby.ts:537–574` checks caller-supplied workspace/project membership, validates intent and parses entities. In-flight intent keys/Redis leases include user, workspace, project and canonical entity pair, with atomic contention handling.
- Cache/reuse and queued research are separate paths. Cache hits can create completed snapshot-only records. Fresh jobs persist status and schedule `runComparisonJob`; `DISABLE_IN_PROCESS_JOBS` selects external-worker mode.
- `job-engine.ts` runs parse → search → extraction → dimensions → facts/embeddings → scores → verdict → result. Normalized evidence, AI telemetry and result JSON are saved. `job-limits.ts` defaults: $0.50, 300 seconds, 12 searches, 10 AI calls; these are configured budgets, not measured capacity.
- Engine admission/retry/orphan recovery plus the bearer-protected drain route recover queued work; Cloudflare worker source invokes drain every two minutes and watchlists hourly. No deployed scheduler/secret or provider capacity was verified.
- `ComparisonDetailPage.tsx` reads `/api/comparisons/:id`, renders status/result and versions. `getComparisonJob` rechecks access; member-only activity/errors are separated from public output. Completed rendering is not proof the cited claims are correct.

### Authorization and shared ownership

- `db-auth.ts`: local personal owner or organization membership gates workspace access. Private comparison reads require current workspace membership (legacy workspace-less records use creator ownership); mutations require appropriate creator/admin/owner rights. Public visibility alone must never authorize private notes/version telemetry.
- `/api/v1/comparisons` additionally checks API-key scopes and its bound workspace. New clients should not use a public slug or caller-provided canonical ID as a bypass.
- `workspace.ts` creates local records, then calls `createOrLinkSnapSolveWorkspace` and persists link/status/error metadata. A failed Core link is not proof the workspace is canonical or available cross-product.
- `snapsolve-core.ts` signs JSON with HMAC over timestamp and bytes, sends product identity, uses a three-second timeout and HTTPS enforcement in production. Session, entitlement and product-workspace endpoints use `/api/core/v1/…`. These are the SideBy-side contracts; deployed Core enforcement/schema/configuration was not independently tested.
- Actual local bridge only asserts email verification when the caller explicitly supplies `emailVerified === true`; email presence alone is no longer sufficient there. **PR-base difference:** `snapsolve-core.ts:161/183/209` still sends `email_verified: Boolean(args.email)`. The older contract document's concern is therefore not closed for remote main or deployments; no Core-side exploit or enforcement outcome was established.
- Actual local `subscription.ts` normally uses allowed matching Core product/feature entitlements or explicitly enabled workspace-session entitlement; missing/unavailable bridge falls back to free/unknown, not legacy paid rows. **PR-base difference:** `subscription.ts:297–304` only fails closed when Core billing is configured, otherwise calling `resolveLocalState`. Local removal is not shipped by this documentation PR. **Operator exception:** `SIDEBY_COMPED_BUSINESS_USER_IDS` can return an active business state before Core resolution (local `subscription.ts:223–245`, base `:285–286`). This exception exists in both. It contradicts older blanket “no local paid override” copy; authorization/configured use was not established here. Do not create or extend a competing authority.
- `rate-limit.ts` translates resolved plan into quotas; a denied paid entitlement is not a grant of paid limits. It is not evidence that every local workspace is mapped to the intended Core workspace. Checkout/portal point to central billing; live purchase/cancel/revocation were not run.
- Completion and saved-decision events use a persisted Core outbox. Retry/idempotency source exists; live delivery/points outcomes are not certified.

### Save, decision, follow-up, refresh, export, share

| Journey | Real integration / boundary |
| --- | --- |
| Favorite/folder/tags | `ComparisonDetailPage` / history → `POST /comparisons/:id/manage`, `action: organize`; server mutation guard and acknowledgement |
| User decision / weighted scenario | `DecisionReceiptPanel.tsx` and `DecisionMatrixPanel.tsx` → `/api/decision-matrices`; explicit choice/snapshot metadata distinct from AI recommendation; member authorization |
| Local decision board | `DecisionIntelligencePanel.tsx` → browser localStorage only, not shared backend persistence; see G2 |
| Team notes/votes | Comparison-scoped member-only routes; not granted by public visibility |
| Follow-up | `POST /comparisons/:id/actions`, `action: follow-up` → `answerFollowUp`; access check, stored/snapshot facts, vector/keyword retrieval, grounded response and persisted questions. Current dirty source includes attribution fixes absent from PR base |
| Refresh/retry/version | Manage route → refresh engine or failed-job requeue; mutation access, rate limits, stored versions. No real provider execution performed |
| Export | Same actions route, `action: export`, Markdown/Markdown-table/JSON → `exportComparison`; access and optional API-key workspace check; private questions omitted for non-members; cached snapshot Markdown gap G3 |
| Public sharing | Private brief-derived records must not simply become public. Dedicated server-generated entity-pair public snapshot → publish eligibility based on server input scope, pipeline evidence and claim/source correspondence → allowlisted public projection/by-slug read |

### PWA, indexing, quality and observability

- Service worker precaches shell/static assets; API comparison/research/mutation traffic is `NetworkOnly`, not private result offline storage. Offline drafts and safe update orchestration are implemented separately. Do not promise complete offline research/history from shell installation.
- Push includes permission/subscription UI, server storage/delivery helpers, validated worker payload and same-origin deep links. No notification was sent and no installed iPhone lifecycle was exercised in this audit.
- Public crawlability is implemented through generated/pre-rendered public pages, HTML verification, public comparison/collection SEO and sitemap routes, plus private-route noindex. Current dirty SEO route changes and remote commits must not be described as a verified deployed indexing state.
- Client PostHog is consent/host gated with input/text masking support; server capture uses its own analytics helper. Sentry/log scrubbers exist. No PostHog workspace, production event delivery, recording or external credential-revocation audit was performed.
- Strict typing is the repository convention, but inspected app/API TS configs set `strict: false`. Passing current typechecks is not proof strict types are globally enforced.
- Motion/design direction: preserve expressive GSAP/web polish and platform-appropriate native motion; meaningful state, reduced-motion/transparency, accessibility and performance. No redesign or rendered contrast claim is part of this work.

## Five ranked verified gaps

Severity here describes product impact, not a claim of exploitation in production. G1–G4 are current source defects supported by isolated no-network observations; G5 is a verified implementation/strategy gap in located code. Search/verification limits are not silently counted as extra defects.

### G1 — Private hot-cache reuse bypasses workspace/project isolation

**P1 — confidentiality and decision correctness.** Intended: private reuse stays in the authorized identity/workspace/project and relevant decision context; source membership revocation cannot be bypassed.

- Current local evidence: `cache-layer.ts:157–158` builds `user:<userId>:<canonicalSlug>`; `job-engine.ts:719` populates that key; `sideby.ts:706–738` reads it and writes a new completed record in the destination scope without authorizing the source record. Canonical slug is entity-pair-only (`query-normalizer.ts:70`), not full context.
- Same problematic chain is present on PR base: [key:157](../../frontend/api/_lib/cache-layer.ts#L157), [population:673](../../frontend/api/_lib/job-engine.ts#L673), [lookup:688](../../frontend/api/_lib/sideby.ts#L688), [new record:708](../../frontend/api/_lib/sideby.ts#L708).
- Executed observation: warm the real cache with same-user workspace A private context; mock destination B membership as allowed, source comparison access as denied, DB/locks and validators only; invoke the real `createComparisonJob` for B and the same pair with different context. It returns completed and inserts B with `AUDIT_PRIVATE_ORG_A_CONTEXT`. No network/provider/real DB is involved.
- Impact: same-user switching can copy team-private research into another scope, retain old private context and allow persistence beyond source authorization. This demonstrates the code path, not that a deployed incident occurred.

### G2 — Decision board replays private decisions across accounts

**P1 — persistent browser privacy leak.** Intended: saved private queries/winners are identity/workspace scoped, purged or inaccessible after sign-out/switch, and shared-device users see only their own data.

- `DecisionIntelligencePanel.tsx` local `1332–1365` uses one `sideby:decision-board:v1` key with query, winner and comparison ID, no identity/workspace; `1396–1404` renders those records. The active result page mounts this panel at local lines 490/614.
- `AuthContext.tsx:219–240` explicitly clears auth/query/draft/workspace keys on sign-out but not this board. The board also does not subscribe to identity changes.
- PR base has the same board logic at [1303–1335](../../frontend/src/components/Comparison/DecisionIntelligencePanel.tsx#L1303); base sign-out also omits the board key.
- Executed observation: preload a synthetic prior principal's private query; mount the actual board element obtained from the live exported panel with an unrelated comparison; `AUDIT_PRIVATE_A_DECISION` is rendered without any identity check. Sign-out omission is source-verified, not a real-account browser journey.

### G3 — Markdown export drops evidence from snapshot-only cached records

**P2 — broken durable decision/evidence handoff.** Intended: an export preserves the completed report's recommendation and citations, including cache/reuse results.

- `sideby.ts:366–437` creates cache-hit comparisons with result JSON and analytics but does not populate normalized evidence rows. PR base equivalent begins at [sideby.ts:347](../../frontend/api/_lib/sideby.ts#L347).
- Both baselines: [export-engine.ts:166–195](../../frontend/api/_lib/export-engine.ts#L166) reads normalized tables; [255–305](../../frontend/api/_lib/export-engine.ts#L255) builds Markdown solely from those rows (apart from taxonomy). JSON includes saved `comparison.result` at line 224.
- Executed observation: mocked authorized completed snapshot-only record has a verdict, one source and fact in JSON, no normalized rows. Real Markdown exporter returns `Sources: 0` and omits the saved fact, source URL and recommendation. This is not a general claim that all exports fail.

### G4 — Workspace cache hydrates another identity's metadata

**P2 — cross-account metadata disclosure and wrong-context UI.** Intended: cached workspace metadata belongs to the current principal, never the previous device user; switching identity clears old state before display.

- Both baselines: [WorkspaceContext.tsx:10–16](../../frontend/src/contexts/WorkspaceContext.tsx#L10) has one global cache shape with no user ID; [66–89](../../frontend/src/contexts/WorkspaceContext.tsx#L66) reads/writes it; [113–115](../../frontend/src/contexts/WorkspaceContext.tsx#L113) initializes UI from it before identity-bound fetch completes.
- Explicit app sign-out normally clears this key; the defect covers reload/session replacement, external sign-out or another tab/account that does not execute that handler. The effect's cancellation flag protects one fetch path but does not validate initial cached ownership.
- Executed observation: cached synthetic A workspace, authenticated `user_b`, real WorkspaceProvider, pending mocked B request → consumer displays “Private A workspace.” This proves metadata exposure, **not** a server membership bypass or disclosure of A's comparisons through the API.

### G5 — Located mobile implementation is not the selected SwiftUI application

**P1 roadmap gap — priority native product has no located conforming implementation.** Intended: Swift 6.4+, SwiftUI-only, minimum iOS 26, shared authorized backend records.

- [SwiftUI plan:3](../ios/SIDEBY_SWIFTUI_26_PRODUCT_PLAN.md#L3) explicitly says this is a proposed plan and RN is the earlier candidate; line 143 gates S00/S01 on reviewed recovery/contract work. Ledger keeps historical B00–B02 in revision-needed states, not accepted native implementation.
- Actual located mobile `package.json` has Expo `~57.0.28`, React Native `0.86.3`, Expo Router `~57.0.26`; `app/` screens are TSX. `ios/SideBy/AppDelegate.swift:1–37` imports Expo/React, subclasses ExpoAppDelegate and starts the React factory. A `.swift` extension and `.xcodeproj` do not establish SwiftUI.
- Bounded discovery inspected Dev, Documents, Desktop, Developer (if present), Dev(Mobile), ZCodeProject, Archive, dyad-apps (depth ≤7), Downloads/Backups (depth ≤5), pruning dependencies, Git, Pods, build/cache directories. Other products' SwiftUI projects were found; no SideBy SwiftUI App/project was located. This does not assert absence on unsearched disks, cloud accounts or every hidden worktree.
- Current Expo types/Jest pass; that does not implement or certify the SwiftUI target. Preserve Expo as contract/behavior evidence; do not start a parallel identity/billing authority or spend time on unrelated RN polish.

## Verification executed on 2026-12-08

| Check | Result | Scope / limitations |
| --- | --- | --- |
| Web `pnpm exec tsc --noEmit --incremental false -p tsconfig.app.json` | Exit 0 | Actual dirty web checkout; avoids writing build-info files |
| Web `pnpm exec tsc --noEmit --incremental false -p api/tsconfig.json` | Exit 0 | Actual dirty API, not the docs PR base |
| Web `pnpm exec eslint .` | Exit 0, no output | Actual dirty checkout; no autofix |
| Focused existing Vitest suites | 16 files, 111 tests passed, exit 0 | Auth-render stability, API identity, comparison/org/project authorization, central subscription/identity, duplicate intent, job concurrency, grounding, partial results/follow-up snapshot, PWA and artifact safety; mocked, not provider/DB integration |
| Scratch defect observations | 5 files, 5 tests passed, exit 0 | Tests assert current defective behavior (two observations cover G1). Not fixes, not production E2E and not added to repository tests |
| Expo `pnpm exec tsc --noEmit --incremental false` | Exit 0 | Historical React Native source |
| Expo `pnpm exec jest --runInBand` | 16 suites, 139 tests passed, exit 0 | React test-renderer/act warnings present; process exited normally, unlike historical open-handle report |
| Git source identities and mobile discovery | Completed | Fetched remote main, local ahead/dirty state, clean mobile SHA, bounded search as above |

Scratch reproductions and logs remain outside repositories at `/Users/aminsobor/.capy/work/SIDE-3/`. Runner: `cd /Users/aminsobor/Dev/SideBy/frontend && pnpm exec vitest run --config /Users/aminsobor/.capy/work/SIDE-3/vitest.audit.config.ts`. Files: `cache.audit.test.ts`, `job-cache.audit.test.ts`, `decision-board.audit.test.tsx`, `workspace.audit.test.tsx`, `export.audit.test.ts`. These use synthetic strings and mocks; no real identities or secrets.

Focused existing test command (from actual `frontend/`):

```sh
pnpm exec vitest run \
  api/_lib/__tests__/comparison-org-membership.test.ts \
  api/_lib/__tests__/project-scope-auth.test.ts \
  api/_lib/__tests__/subscription-resolution.test.ts \
  api/_lib/__tests__/snapsolve-identity.test.ts \
  api/_lib/__tests__/duplicate-intent.test.ts \
  api/_lib/__tests__/job-concurrency.test.ts \
  api/_lib/__tests__/research-grounding.test.ts \
  api/_lib/__tests__/partial-result-grounding.test.ts \
  api/_lib/__tests__/followup-snapshot.test.ts \
  src/contexts/__tests__/auth-render-stability.test.tsx \
  src/lib/__tests__/api-identity-isolation.test.ts \
  src/lib/pwa/__tests__ scripts/build-safety.test.ts
```

**Not run / not established:** complete web suite, production build/artifact generation, dependency audit, deployed browser journeys, fresh citation truth audit, Core purchase/cancel/account linking, DB schema/migration/backup state, worker deployment/queue load, PWA installation/offline device lifecycle/push delivery, native simulator/archive/device/App Store release. No existing historical screenshot, test count or source filename closes these gates.

## One recommended next task

**Close identity/workspace cache isolation (G1, G2, G4) before more native or visual feature work.**

On a newly verified integration base, preserve the existing local work and implement one narrow security slice:

1. Private hot-cache identity includes user, local workspace/project and full relevant comparison context; retain source provenance and recheck current source authorization/revocation before reuse. Do not use cached private result JSON as its own permission proof.
2. Browser board/workspace caches are principal/workspace scoped with deliberate retention; clear in-memory/persisted old-scope state and cancel/reject old-scope responses on sign-out, session replacement and workspace change. Do not let “local-only” mean “safe on a shared device.”
3. Regression tests must fail on today's behavior and cover same user X→Y, private source revocation, same pair/different context, A→sign-out→B, initial cached-A/live-B mount, external/session replacement and delayed A response after B becomes active. Then rerun authorization, duplicate-intent, auth/API/PWA tests, types and lint.

Acceptance: no private context, query/winner or workspace metadata appears in the wrong authorized scope; expected safe same-scope reuse still works; existing product changes are not staged accidentally. Export repair and S00/S01 native foundation remain subsequent distinct work, not bundled here. Current staging/device/release uncertainty remains explicit until separately verified.
