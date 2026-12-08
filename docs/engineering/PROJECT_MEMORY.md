# SideBy engineering memory

Last verified: **2026-12-08, Asia/Baku**. This is a compact navigation index, not a release certificate. Revalidate source, instructions and environment before acting.

## Product and journeys

SideBy owns evidence-backed comparisons and decision records: describe two alternatives and context → authenticate → choose workspace/project → create and follow a real research job → inspect recommendation, uncertainty and citations → record a decision/favorite → reopen, follow up, refresh, export or deliberately publish a separate public snapshot. AI recommendation, weighted scenario and the user's decision are different things.

SideBy signup must establish or link the same canonical ecosystem identity recognized by Snap Cockpit (SnapSolve Cockpit), not an independent account/billing silo. SnapSolve Core owns canonical workspace mapping, subscriptions/entitlements and transactions; shared security and backend services follow ecosystem contracts. SideBy owns its authorized comparison/decision records and local↔Core IDs; shared authority does not imply one physical database. Web and future native clients must use the same authorized contracts. Provisioning, linking and revocation are requirements, not certified deployed behavior. An HTTP citation establishes attribution, not factual truth.

## Source and ownership index

- **Detailed map, ranked findings, reproductions and checks:** [SYSTEM_MAP_2026-12-08.md](SYSTEM_MAP_2026-12-08.md).
- **Actual web/backend checkout:** `/Users/aminsobor/Dev/SideBy`; revalidated local `main` at `5a1f4ffba3622c7343b08851a7a92ef6f34798d4`, 48 commits ahead of remote main, with 32 pre-existing unstaged paths and two untracked engineering documents. Original files, index, branch refs and history are preserved.
- **Integration candidate:** `capy/consolidate-sideby-main-20261208` in SIDE-4's isolated checkout. Preserves actual main ancestry, merges documentation PR aminss99/sideby#182 and existing local Core-parity commit `4a2a0bb`, and captures 31 inspected dirty paths. The dirty generated `tsconfig.app.tsbuildinfo` is excluded. No checkpoint refs, credentials, real auth fixtures or environment files were published; `.env.example` contains placeholders/configuration only.
- **Fetched remote / prior documentation PR base:** `0cf6b9c8d6c260854a06f3c047544d607b55a2aa`. All other local/remote product branches inspected are ancestors of actual main; they must not be replayed. Local integration checks **do not certify a deployed build**.
- **Located mobile checkout:** `/Users/aminsobor/Documents/antigravity/excited-volta`, clean at `74552605b9856abeaa60a6dc357615ec1112a281`, published as `aminss99/sideby-ios`. It is Expo/React Native, not SwiftUI. No SideBy SwiftUI application was found in the bounded project-root search described in the map.
- **Web entrypoints:** `frontend/src/main.tsx`, `App.tsx`; active create/history flow `pages/app/ComparisonsPage.tsx`, result `ComparisonDetailPage.tsx`; public result `pages/Compare.tsx`. `hooks/useComparisonEngine.ts` exists but had no consumer in the inspected source.
- **Backend/contracts:** `frontend/api/[...path].ts` → `_routes/`; `_lib/sideby.ts`, `auth.ts`, `db-auth.ts`, `route-guard.ts`, `subscription.ts`, `snapsolve-core.ts`; `frontend/src/db/schema.ts`; `src/lib/insights/` and comparison display types.
- **Research/recovery:** `_lib/job-engine.ts`, `job-limits.ts`, `followup-engine.ts`, `refresh-engine.ts`, `export-engine.ts`; `_routes/jobs/drain.ts`; `workers/sideby-cron/`.
- **PWA/public indexing:** `frontend/src/sw.ts`, `src/lib/pwa/`, `src/hooks/usePushSubscription.ts`, API push routes; `frontend/vercel.json`, public SEO routes and `frontend/scripts/{generate-sitemap,generate-homepage,verify-public-html}.ts`.
- `backend/` is legacy Spring Boot; browser phone material in `prototypes/` and Expo are references, not the selected native architecture.

## Decisions and precedence

| Date | Decision / rationale | Evidence |
| --- | --- | --- |
| 2026-10-02; reaffirmed 2026-12-08 | SideBy owns comparisons; Core is canonical ecosystem authority. Do not establish another billing/workspace authority. | [Launch plan](../../ECOSYSTEM_LAUNCH_PLAN.md), [ecosystem contract](../product-program/03_ECOSYSTEM_CONTRACT.md), current owner brief |
| 2026-10-19; reaffirmed 2026-12-08 | Native target is Swift 6.4+, SwiftUI-only, iOS 26+. Preserve RN evidence; use a separate native foundation, not a component-by-component port. | [SwiftUI plan](../ios/SIDEBY_SWIFTUI_26_PRODUCT_PLAN.md); [ledger](../ios/EXECUTION_LEDGER.md); [builder instructions](../ios/NEXT_BUILDER_INSTRUCTIONS.md) |
| 2026-12-08 | Bootstrap is audit/documentation only. Current instruction permits safe local checks despite historical execution briefs deferring tests. No production writes, paid AI research, dependency/toolchain changes, redesign or release. | Current owner brief; [audit scope](SYSTEM_MAP_2026-12-08.md#scope-and-evidence-rules) |
| 2026-12-08 | Prioritize iOS/PWA, install/offline/push and public search indexing. Preserve expressive, polished web motion (GSAP; 21st.dev/ReactBits/Coconut UI inspiration), with platform-appropriate motion, reduced motion, accessibility and performance. This is direction, not a redesign assignment. | Current owner brief; [design/motion program](../product-program/04_DESIGN_AND_MOTION.md), SwiftUI plan |
| 2026-12-08 | Owner superseded the documentation merge hold and requested consolidation of existing web/backend work into main for use. Preserve local history and branch refs; no native changes, redesign, paid review spend or production database writes. | SIDE-4 integration brief; NEL-36 |
| 2026-12-08 | Core-parity work is included dormant, not assumed deployed. Existing supported `SNAPSOLVE_CORE_BRIDGE_V2_ENABLED` must explicitly be `true` in SideBy only after a compatible Core rollout is verified. Default preserves v1 session/entitlement behavior, does not auto-link on resolution errors or retry denied v2 calls under v1, and lifecycle routes return honest 503 capability errors while disabled. | Captain compatibility ruling; `snapsolve-core.ts`, `billing/lifecycle.ts`, compatibility tests; available SnapSolve signing/client source |

Explicit owner decisions and applicable instructions outrank old plans; source shows implementation; dated runtime evidence shows only the tested environment. Older “production-grade,” “every source verified,” launch-ready, device or test claims must not be promoted into current proof.

## Verified gaps and priorities

See the map for severity, local and PR-base line references, test observations and limits.

1. **Private hot-cache reuse crosses workspace/project boundaries:** key is user+entity-pair; a mocked real create call copied workspace A's private context into a new workspace B record.
2. **Decision board persists private queries/winners across accounts:** global localStorage key, no principal/workspace binding, not purged by the inspected explicit sign-out handler.
3. **Snapshot-only cached records lose evidence in Markdown export:** exporter reads empty normalized tables rather than the saved report; JSON retains `comparison.result`.
4. **Workspace cache hydration is not identity-bound:** fresh user B mount displays cached user A workspace metadata while B's request is pending.
5. **Located mobile implementation does not satisfy the selected native target:** Expo screens and React-hosting AppDelegate exist; no located SideBy SwiftUI app/foundation.

Additional release risks: staging/deployed identity and migration state are not certified; no current physical-iPhone, research-quality, live paid-plan lifecycle, push-delivery or load evidence. Consolidated billing rejects legacy local paid fallback and preserves the existing comped-business override; unavailable Core is not another billing authority. The compatibility gate does not prove signup provisioning, cross-product linking or revocation.

## Latest changes and checks

The original audit added this index and the linked system map only. SIDE-4 now consolidates the pre-existing product work in an isolated branch without staging or editing the actual checkout. Two bounded integration fixes separate crawler `pagePath` from catch-all API routing `path`, and prevent a current-only decision report from being opened while viewing historical evidence. Billing browser expectations follow the existing branch's canonical `https://www.snapsolve.ink/cockpit/#/subscription?from=sideby` handoff.

2026-12-08 actual dirty web checkout: frontend and API no-emit typechecks **pass**, ESLint **pass**, focused existing tests **111/111 in 16 files pass**. Five scratch observations **5/5 pass** by asserting the current faulty behavior; these are defect demonstrations, not fixes or committed regressions. Historical Expo checkout: no-emit typecheck **pass**, Jest **139/139 in 16 suites pass**, exits normally with React testing warnings. No dependency installation. Commands and limitations are in the map.

**Integration verification:** app/API typechecks, ESLint, 1,085 unit tests in 141 files, production build and 42 public initial-HTML assertions passed locally. The 75 targeted browser checks covering prior CI failures passed across desktop Chromium, iPhone WebKit and Pixel Chromium. A pre-final full browser run recorded 299 passes, 7 skips and 4 stale billing-link assertion failures; those exact assertions were updated to the existing canonical URL, and 21 follow-up checks covering historical report selection and billing handoffs passed on the final reviewed fixture across all three projects. Public pricing at 390/1440px rendered all four plans and the exact canonical handoff without horizontal overflow. Exact-head GitHub CI remains the final full-suite gate; these are local/mocked journeys, not authenticated production or Core-rollout proof. Focused manual integration review has no remaining confirmed blockers; it is bounded review, not the unavailable automatic review or exhaustive certification of the entire consolidation. Existing read-only `db:neon:check` against the actual checkout's configured database passed 34 tables, 21 columns and 7 indexes, including migration 021 tables; equivalence with Vercel production configuration was not verified. No migration was run.

**Exact next action:** finish full browser/CI verification on the integration head, obtain Captain disposition on unavailable automatic review using bounded manual-review evidence, then merge the validated integration PR with a merge commit to preserve ancestry. PR #182 is already an ancestor and must not replay stale documentation. Check the exact merged SHA's Vercel production deployment and public read-only smoke before saying changes are live. Vercel project `sideby` uses root `frontend` and `pnpm run build`; build does not apply SQL migrations. Latest observed production deployment still identifies remote main `0cf6b9c`, not this integration.

**After consolidation:** the previously recommended identity/workspace cache-isolation task (G1, G2, G4) remains open, as does snapshot-only Markdown export. No new probing or remediation of those audit findings occurred during integration.
