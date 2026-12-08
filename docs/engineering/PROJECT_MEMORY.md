# SideBy engineering memory

Last verified: **2026-12-08, Asia/Baku**. This is a compact navigation index, not a release certificate. Revalidate source, instructions and environment before acting.

## Product and journeys

SideBy owns evidence-backed comparisons and decision records: describe two alternatives and context → authenticate → choose workspace/project → create and follow a real research job → inspect recommendation, uncertainty and citations → record a decision/favorite → reopen, follow up, refresh, export or deliberately publish a separate public snapshot. AI recommendation, weighted scenario and the user's decision are different things.

SnapSolve Core owns canonical ecosystem workspace mapping, billing and entitlements. SideBy retains its own authorized records and local↔Core IDs; web and future native clients must use the same backend contracts. An HTTP citation establishes attribution, not factual truth.

## Source and ownership index

- **Detailed map, ranked findings, reproductions and checks:** [SYSTEM_MAP_2026-12-08.md](SYSTEM_MAP_2026-12-08.md).
- **Actual web/backend checkout:** `/Users/aminsobor/Dev/SideBy`; inspected local `main` at `5a1f4ffba3622c7343b08851a7a92ef6f34798d4` with 32 pre-existing unstaged modified paths, no staged or untracked paths before this audit.
- **Fetched remote / documentation PR base:** `0cf6b9c8d6c260854a06f3c047544d607b55a2aa`. Actual local main is 48 commits ahead. Local checks below **do not certify the PR base or a deployed build**. No product edits were copied into the documentation branch.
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

Explicit owner decisions and applicable instructions outrank old plans; source shows implementation; dated runtime evidence shows only the tested environment. Older “production-grade,” “every source verified,” launch-ready, device or test claims must not be promoted into current proof.

## Verified gaps and priorities

See the map for severity, local and PR-base line references, test observations and limits.

1. **Private hot-cache reuse crosses workspace/project boundaries:** key is user+entity-pair; a mocked real create call copied workspace A's private context into a new workspace B record.
2. **Decision board persists private queries/winners across accounts:** global localStorage key, no principal/workspace binding, not purged by the inspected explicit sign-out handler.
3. **Snapshot-only cached records lose evidence in Markdown export:** exporter reads empty normalized tables rather than the saved report; JSON retains `comparison.result`.
4. **Workspace cache hydration is not identity-bound:** fresh user B mount displays cached user A workspace metadata while B's request is pending.
5. **Located mobile implementation does not satisfy the selected native target:** Expo screens and React-hosting AppDelegate exist; no located SideBy SwiftUI app/foundation.

Additional release risks: divergent local/remote baselines; staging/deployed identity and migration state not checked; no current physical-iPhone, research-quality, paid-plan lifecycle, push-delivery or load evidence. Actual local billing resolution rejects legacy paid fallback, but the PR base still calls `resolveLocalState` when Core is not configured. A comped-business override exists in both. Actual local email-verification handling also differs from the PR base. Reconcile these source differences with Core-authority policy rather than assuming remote main contains local safety work.

## Latest changes and checks

This audit adds this index and the linked system map only. Safe, exclusive-create copies are also delivered to the actual requested checkout; existing product edits remain untouched.

2026-12-08 actual dirty web checkout: frontend and API no-emit typechecks **pass**, ESLint **pass**, focused existing tests **111/111 in 16 files pass**. Five scratch observations **5/5 pass** by asserting the current faulty behavior; these are defect demonstrations, not fixes or committed regressions. Historical Expo checkout: no-emit typecheck **pass**, Jest **139/139 in 16 suites pass**, exits normally with React testing warnings. No dependency installation. Commands and limitations are in the map.

**One recommended next task:** close the identity/workspace cache-isolation boundary (findings G1, G2, G4) in one narrowly scoped security PR on a freshly verified integration base. Bind private hot-cache reuse to authorized source scope and full decision context; bind/purge browser board/workspace caches on identity/workspace changes and reject late responses. Prove same-user X→Y, A→sign-out→B, revocation, changed context and delayed-response cases. Preserve user changes; do not bundle export repair, native UI or a redesign. This is a recommendation, not work performed by this audit.
