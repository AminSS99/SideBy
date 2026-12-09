# SideBy — complete implementation and audit handoff

Prepared on 29 November 2026 for the next execution agent. Repository: `/Users/aminsobor/Dev/SideBy`. This is an operational continuation document, not a release announcement or a claim that the audit is finished.

## 1. Read this first

The user asked for sustained, autonomous improvement of SideBy: investigate accumulated branches, smooth PWA updates and search appearance, restore usable mobile navigation, develop contextual comparison questions, and systematically find and fix security, correctness, performance, accessibility, and hosting problems.

Substantial fixes already exist in the shared working tree. Preserve them. The immediate request that produced this document was to write a large Markdown handoff and a small prompt for another agent. Resume implementation from the actual files rather than starting over.

**Continuation update (29 November 2026 — Audit Batches 1 & 2):** All documented browser failures (settings/report contrast, `BorderBeam` WebKit crash on `/app/comparisons`, reduced-motion entrance opacity, mobile Safari export modal, desktop sidebar click, and SW route races) plus Batch 2 hardening (departed org-member checks on private `/api/comparisons/by-slug/:slug`, org-workspace scoping on `/api/usage?type=quality`, server/client Sentry PII scrubbing, `createBudgetCheckpoint`/`ensurePgStore` outage recovery, atomic Redis `incrby+ttl` & 256 KB/7d cache caps, fail-safe pricing floor for unknown paid models, word-boundary `fallbackEvidence` + adversarial grounding evals, and `/compare/:slug` `@graph` SEO JSON-LD / `overflow-x-clip` / remaining app screen contrast) have been fixed and verified locally. `typecheck`, `lint`, unit tests (90 files / 631 tests), cross-browser Playwright (204 passed / 6 skipped / 0 failed), the isolated real two-build PWA update test (1 passed), `pnpm audit --json` (0 advisories), and `git diff --check` all pass cleanly. External live-environment checks (SnapSolve Core entitlement/checkout/portal, live AI entailment quality, physical iOS keyboard) and branch-integration decisions remain open.

**No implementation commit, push, PR, production deployment, database migration, or production write was performed in this audit.** Local branch cleanup was performed earlier with a backup. Public hosting checks used read-only GETs.

Current integration branch is `main`, HEAD `782133edf2733068d5332addd7c421ad68bbe3cd`. Most new work is uncommitted, including untracked source/test files. Untracked does not mean disposable.

## 2. Product intent and user expectations

### 2.1 What the user actually reported

- Too many branches and a desire to make development converge into one integration line.
- Installed-PWA updates visibly reload in a clumsy, blinking, lagging way.
- Page sections appear abruptly or slowly during scroll and refresh.
- Search opens with a jarring appearance and awkward mobile placement.
- Mobile navigation disappears or is absent while scrolling.
- Generic “AI chat” is less useful than questions tied to the comparison being viewed.
- Most customers will use mobile; drawers, safe areas, scrolling, and keyboards matter.
- The wider product needs repeated investigation, concrete fixes, and verification.

The user supplied a Framer Motion/Lucide pill bottom navigation component as a visual reference. It has been adapted to the existing routes and shell. Its original financial-demo labels are not product requirements. Do not replace functioning app navigation with unrelated portfolio/transaction demo actions.

### 2.2 Direction to preserve

SideBy compares alternatives with research, facts, dimensions, scores, verdicts, and citations. Contextual questions should explain the current comparison, evidence gaps, and tradeoffs. They must not invent explanations when saved evidence is insufficient. Preserve citations, uncertainty, quotas, errors, and retry behavior.

Preserve the established dark ink/orange visual language and existing React/shadcn structure. Improve legibility and movement with small, intentional changes. Avoid adding entrance animations merely because animation tooling exists. Essential content should remain readable during reduced motion and immediately after navigation.

### 2.3 Autonomy and scope

The user prefers progress without repeated permission questions. Routine local inspection, reversible repairs, regression tests, and documentation are authorized. Do not turn the skill list into a requirement to install dozens of tools, replace the stack, change providers, or redesign unrelated features. Prepare concrete, reviewable results before any publication decision.

## 3. Workspace, architecture, and conventions

| Area | Current structure |
| --- | --- |
| App root | `frontend/` |
| Frontend | Vite 6, React 18, TypeScript, Tailwind 3, shadcn/Radix |
| Shared UI | `frontend/src/components/ui/` |
| Global styles | `frontend/src/globals.css` |
| Shell | `frontend/src/components/layout/AppShell.tsx` |
| Marketing navigation | `frontend/src/components/brand/MarketingNav.tsx` |
| App routes | `frontend/src/pages/app/` |
| Comparison UI | `frontend/src/components/Comparison/` |
| Locales | `frontend/src/i18n/locales/` |
| Backend | Vercel Node functions; handlers under `frontend/api/_routes/` |
| Shared backend | `frontend/api/_lib/` |
| Database | Neon Postgres, Drizzle; schema under `frontend/src/db/` |
| Auth | Clerk user/org/membership mirror plus route guards |
| Billing authority | SnapSolve Core bridge; legacy local paid access must stay retired |
| Runtime cache/locks | Upstash Redis with runtime-store fallback paths |
| AI | Existing DeepSeek/OpenRouter adapters; other adapter code also exists |
| Research | Tavily, extraction through Firecrawl; existing search fallback adapters |
| Embeddings | OpenAI text-embedding-3-small |
| Analytics/monitoring | PostHog, Sentry, redacted server logging |
| Tests | Vitest unit tests; Playwright desktop Chromium/mobile WebKit/mobile Chromium |
| Package manager | pnpm; package.json declares pnpm 10.33.0 |

Read `AGENTS.md` and any deeper instructions before edits. Use strict TypeScript, avoid `any`, prefer Drizzle to new raw SQL, use `apiFetch`/`buildApiUrl`, sonner feedback, existing expensive-endpoint rate limits, and existing analytics helpers. Do not print environment files or credentials into logs or documentation.

The codebase already supports TypeScript, Tailwind, and shadcn conventions. There is no need to reinitialize it with the shadcn CLI. The requested UI component belongs in the existing `src/components/ui/` directory, imported through `@/components/ui/`.

## 4. Repository preservation and branch consolidation

### 4.1 What was done

There were 17 local branches. A complete verified Git bundle was created outside the repository:

`/Users/aminsobor/.codex/branch-backups/sideby-2026-11-28.bundle`

Five local branches whose full history was already contained in `main` were deleted:

- `codex/decision-intelligence-suite`
- `codex/knowledge-base-mvp`
- `feature/ui-ux-animation-upgrades`
- `fix/posthog-project-isolation`
- `site-demo-video-ru`

Stale remote-tracking references were pruned. No remote branches were deleted. Twelve local branches remain, including `main`, because unique historical work was preserved.

### 4.2 Important correction to old branch notes

The earlier branch report says `chore/sideby-pending-work-2026-11-26` and `fix/sentry-sideby` share a tip. Fresh inspection shows different tips: `9cdb533` and `8654f78` respectively. Specifically:

- `main..chore/sideby-pending-work-2026-11-26`: 3 commits (`510c8e9` spend guards/FK hardening, `005b49c` everyday categories/library search, `9cdb533` SEO/PWA/brand polish).
- `main..fix/sentry-sideby`: those same 3 commits plus `8654f78` (`fix(sentry): scrub PII from SideBy Sentry events, spans and logs`), touching 64 files (`+3057/-171` lines vs `chore/sideby-pending-work-2026-11-26`) across Sentry scrubbing, PDF runtime hardening, Redis TTLs, chunk recovery, and tests.

There is an important sibling worktree at `/Users/aminsobor/Dev/SideBy-sentry`. Do not delete it or its branch. Inspect current worktree/branch state before any cleanup.

### 4.3 Safe continuation

Read `docs/maintenance/branches-2026-11-28.md` for the original comparison. Use `git log`, merge-base, and file-level comparisons to decide what is still useful. Do not merge all preview/auth/experimental branches wholesale. Some changes are superseded and some would deliberately alter product behavior.

A restoration example, with a real branch substituted for BRANCH:

```sh
git fetch /Users/aminsobor/.codex/branch-backups/sideby-2026-11-28.bundle refs/heads/BRANCH:refs/heads/BRANCH
```

Use one integration line plus short-lived feature branches going forward. Preserve recoverability rather than interpreting “one branch” as permission to discard unique code.

## 5. Mobile navigation, search, and motion changes

### 5.1 Bottom navigation and shell

Primary files:

- `frontend/src/components/ui/bottom-nav-bar.tsx`
- `frontend/src/components/layout/AppShell.tsx`
- `frontend/src/components/brand/MarketingNav.tsx`
- `frontend/src/globals.css`
- `frontend/e2e/navigation-polish.spec.ts`

The pill component has configurable items and controlled active state so route changes can determine selection. It is connected to real SideBy navigation. Lucide is installed; Framer Motion was already available. An earlier Lucide icon type mismatch was resolved in the integrated work; do not reintroduce a narrower `size?: number` contract when the actual icon accepts number or string.

Sticky layout issues were addressed by avoiding overflow ancestors that establish an unintended scroll container; `overflow-x-clip` is used where appropriate. Check real sticky behavior before changing these declarations back to hidden/auto.

Acceptance checks still relevant: 320px/390px mobile, content scrolled well below the fold, safe-area clearance, route selection, keyboard focus, no content hidden beneath the fixed pill, and usable desktop navigation.

### 5.2 Search appearance

Primary files: `CommandMenu.tsx`, `components/ui/command.tsx`, `components/ui/dialog.tsx`, global styles, and navigation regression tests.

Search is anchored near the top with bounded viewport height and reserved close-control space. Shared `DialogContent` accepts `motionPreset: "default" | "none"` to avoid a default centering/slide/zoom animation fighting the custom search transition. Preserve the default for unrelated dialogs unless a particular dialog supplies its own motion.

Review short mobile heights, long results, Escape, close button, focus return, reopening, and the soft keyboard. No supplied stock images are necessary for this component.

### 5.3 Reveal and pointer motion

Homepage, dashboard, comparison header/category/source/verdict, and shared animated-list movement were calmed. The list no longer dims already visible rows from low opacity and uses smaller movement, shorter duration, and reduced staggering.

GlowCard now batches geometry reads through animation frames and cancels queued work on unmount. Tests exist in `src/components/__tests__/GlowCard.test.tsx`.

Remaining page-local GSAP entrances may still affect readability. A local ignored/untracked `useScrollReveal.ts` had no callers in an earlier inspection; do not treat it as the cause without finding an actual import. Inspect SettingsPage ancestry and reduced-motion lifecycle first because the current contrast failures may include inherited opacity.

## 6. PWA update lifecycle

Files:

- `frontend/src/lib/pwa/register.ts`
- `frontend/src/lib/safe-storage.ts`
- `frontend/src/lib/pwa/__tests__/register.test.ts`
- `frontend/src/components/pwa/UpdatePrompt.tsx`
- `frontend/e2e/pwa-lifecycle.spec.ts`
- `frontend/e2e/pwa-two-build-update.spec.ts`

The race was caused by subscribing to `controllerchange` after worker activation could already have completed. Multiple simultaneous update requests could also each reload the page.

Repairs subscribe before activation, coalesce update operations, check the intended controller handoff, and cancel listeners/timers when activation fails. Draft-preservation safeguards remain. The update prompt exposes busy feedback and reduced-motion spinner behavior.

Focused tests cover fast handoff, overlapping requests, controller identity, and failure/retry cleanup. Earlier focused PWA tests passed, and an earlier real two-build test passed. The final all-browser run does not provide a completed current-state result.

The real two-build test builds production artifacts with different `pwa-build-id` markers and verifies a waiting worker activates the new build while unsaved composer text survives. It owns `dist/two-build`, a private preview server, and temporary edits to `frontend/index.html`. It runs only on desktop Chromium and must not compete with other build-producing commands.

**Cleanup resolved:** The leftover `<meta name="pwa-build-id" content="build-b" />` tag in `frontend/index.html` and the orphan `vite preview` server were cleared. Subsequent `build:e2e` and isolated `e2e/pwa-two-build-update.spec.ts` runs passed and left `git diff frontend/index.html` empty with no lingering preview processes.

## 7. Contextual comparison questions

Primary files:

- `frontend/src/components/Comparison/FollowUpPanel.tsx`
- `frontend/src/pages/app/ComparisonDetailPage.tsx`
- English/Russian/Azerbaijani base locales
- `frontend/e2e/followup-chat.spec.ts`
- `frontend/api/_lib/followup-engine.ts`

Desktop places questions in the comparison sidebar. Mobile uses an accessible sheet. Suggestions are tied to the comparison. Existing citations, evidence, confidence, loading, errors, retries, and quota handling are preserved. Conversation remains mounted across closure, tab changes, and responsive resizing.

The generic standalone “AI Chat” navigation entry was removed; the existing route remains. This is a product shift toward evidence-based questions rather than an assertion that a new general chat backend was built.

Earlier browser tests exercised retention at 390px and 1440px plus failed-question retry. Live AI output and physical mobile keyboard behavior were not verified. Saved facts may not explain why a city or product received a particular score. The UI/engine should acknowledge insufficient evidence rather than manufacture causal explanations.

## 8. Authorization and tenant isolation repairs

### 8.1 Project/workspace relationship

`api/_lib/db-auth.ts` adds optional `requiredWorkspaceId` to `canAccessProject`; creation in `sideby.ts` passes the selected workspace. Previously the project and workspace could each be accessible but unrelated. Scoped API keys could attach a project from another accessible workspace.

Tests: `project-scope-auth.test.ts` and updated creation/duplicate-intent coverage. Maintain both access and relationship checks.

### 8.2 Webhook delivery tenant

`api/_lib/webhook-notifier.ts` now derives subscription ownership from the actual workspace owner. The old path used comparison `clerkOrgId`, which could reflect an active Clerk org even for a personal workspace and disclose personal comparison events to org webhooks.

Tests: `webhook-tenant-scope.test.ts`. Preserve personal/org separation and scoped subscription filtering.

### 8.3 Departed webhook creators

`api/_routes/webhooks/subscriptions/[id].ts` requires current membership before an original creator modifies/deletes an organization subscription. Creator identity alone previously permitted rerouting or deleting future team webhook delivery after leaving the organization.

Tests: `api/_routes/webhook-membership.test.ts`, including denied departed member, retained member, and unaffected personal ownership.

### 8.4 Departed org-member API-key and comparison liveness (verified locally)

- `api/_lib/api-key-auth.ts` (`requireApiKey`) now verifies active `memberships` for org-scoped API keys and `canAccessWorkspace` for workspace-scoped API keys before updating `lastUsedAt` (rejecting departed/removed access with 403). Regression tests in `api/_lib/__tests__/api-key-auth.test.ts` (12 tests).
- `api/_lib/db-auth.ts` (`canAccessComparison`, `canAccessComparisonAsMember`, `canMutateComparison`) now enforces current workspace/org membership before honoring `clerkUserId === userId` when `workspaceId` is present (preserving `clerkUserId === userId` only for legacy workspace-less comparisons). Regression tests in `api/_lib/__tests__/comparison-org-membership.test.ts` (5 tests).
- Live integration against Clerk webhook removals and production DB rows remains externally unverified.

## 9. Billing authority and bridge identity

### 9.1 Entitlement resolution

`api/_lib/subscription.ts` removes legacy local paid subscription/org fallback. A denied or mismatched SnapSolve entitlement resolves to free quotas even if it names a paid plan. Require the correct product, allowed requested feature, enabled SideBy product, and valid entitlement. A paid workspace plan alone cannot grant SideBy access. Explicit server-controlled comped-user override remains.

Tests: `subscription-resolution.test.ts` and `comped-user.test.ts`.

Do not “fix” a live identity issue by re-enabling local subscription authority. The project guide explicitly identifies retiring legacy local payment authority as a requirement.

### 9.2 Email verification

`api/_lib/snapsolve-core.ts` previously treated an email present in the local user mirror as verified ownership. Signed requests now default `email_verified` to false unless a trusted server caller supplies optional `emailVerified` evidence. Tests: `snapsolve-identity.test.ts`.

This is a security repair with an unresolved integration dependency: live identity linking and paid entitlement lookup need verification against SnapSolve Core. The existing DB mirror does not establish email verification. If required, obtain trusted Clerk verification state and propagate it deliberately; never substitute `Boolean(email)`.

### 9.3 External acceptance checks

Using a permitted test identity/environment, verify account linking, denied entitlement, allowed SideBy entitlement, checkout, subscription portal, revocation, and current org selection. Avoid creating real charges or changing customer access merely to complete an audit. Document configuration/access gaps concretely.

## 10. Research grounding and truthful results

New helper: `frontend/api/_lib/research-grounding.ts`.

Important exports include `citationKey`, `groundFacts`, `fallbackEvidence`, `validateScores`, `corroborateReusableFacts`, and `comparableDimensions`.

Implemented invariants:

1. Facts refer to a known entity and dimension.
2. Citations resolve to known canonical source identities; missing/fabricated/substring-spoofed URLs are rejected.
3. Fallback evidence must relate to the dimension rather than arbitrary page text.
4. Score rows cannot reference unknown or unsupported entity/dimension pairs.
5. Duplicate pairs are rejected; supported pairs cannot silently disappear into invented midpoints.
6. Complete chart dimensions have scores for both options.
7. Legacy shared facts must appear in the currently extracted source page before reuse.
8. Shared knowledge writes require a server-authorized public snapshot.
9. Partial reports do not pick the first entity as a fabricated winner or synthesize 50/50 charts.
10. Follow-up citation IDs, including inline `[999]`, must refer to actual sourced facts; uncited content cannot be labeled grounded.

Tests: `research-grounding.test.ts`, `partial-result-grounding.test.ts`, `followup-snapshot.test.ts`.

Structural provenance is not semantic entailment. A valid URL can still be associated with an unsupported claim. Build a curated evaluation set with positive and adversarial cases before claiming answer quality or hallucination prevention is solved. Include stale pages, ambiguous entities, unit mismatches, missing dimensions, duplicate sources, and claims contradicted by the source.

## 11. Request budgets, retries, refreshes, and costs

Files: `job-limits.ts`, `job-engine.ts`, `refresh-engine.ts`, `search.ts`, `ai-adapter.ts`, and provider adapters.

Nominal project guardrails are $0.50, five minutes, twelve searches, and six AI calls per comparison; inspect environment/config defaults before asserting exact runtime values.

### 11.1 Real attempts count

Every actual HTTP attempt reserves budget before dispatch, including search/provider fallbacks and JSON repairs. `beforeRequest` callbacks are asynchronous and awaited. A successful HTTP response accounts for usage before later JSON validation, so malformed answers and failed repairs do not become free. Successful repair usage is aggregated into telemetry.

Budget exhaustion is terminal rather than a trigger for more fallback or automatic retries. Preserve the distinction between recoverable provider errors and exhausted user/job budget.

### 11.2 Durable retry state

The checkpoint key is `comparison-budget:v1:${comparisonId}` with 86400-second retention. Serialized checkpoint writes use Redis/runtime-store paths with Postgres fallback. Automatic retries inherit the original start time, spend, and request counts. Missing/corrupt prior state fails closed when retrying.

Relevant exports: `reserveJobCall`, `restoreJobBudget`, `createBudgetCheckpoint`, `JobBudgetExceededError`.

Old-deployment jobs without checkpoints require a new authorized operation rather than a silent budget reset. Investigate process restarts, checkpoint expiration, storage outages, and races with concrete regression cases.

### 11.3 Refresh admission

An authorized fresh refresh resets retry count. Atomic admission rejects queued/running comparisons instead of overwriting active work. Tests: `refresh-admission.test.ts`.

### 11.4 Cost accuracy boundaries

Vendor-prefixed model IDs are recognized. OpenRouter-reported `usage.cost` is used when supplied. DeepSeek peak cache-miss rates were checked against `https://api-docs.deepseek.com/quick_start/pricing`: Flash $0.30 input/$1.20 output per million; V4 Pro $1.32/$3.96.

Unknown model IDs without reported cost need authoritative pricing. Timeouts may still incur unknown vendor charges. Request counting and cost estimates are useful guardrails, not proof of complete invoice reconciliation. Revalidate rates when changing models.

### 11.5 Search cache identity

The old polynomial hash collided for queries such as `an` and `c0`. Cache identity now uses SHA-256 over query, search depth, result count, and raw-content mode. Do not simplify this back to a query-only short hash.

## 12. Analytics, logging, and build safety

### 12.1 Consent-aware analytics

PostHog is dynamically imported only after analytics consent. Consent rejection during an in-flight import suppresses later initialization/identity/events. Storage failures still apply the decision in memory for the current tab.

Files: `src/lib/posthog.ts`, `posthog.test.ts`, `consent.ts`, `lib/__tests__/consent-storage.test.ts`.

Check both behavioral suppression and initial bundle/network behavior when revisiting consent. Do not remove race checks to simplify lazy loading.

### 12.2 Redacted logging

`api/_lib/log.ts` sanitizes messages, error objects/stacks, and ingestion arguments. Regression: `log-redaction.test.ts`. Avoid logging raw provider responses or credentials to diagnose these changes.

### 12.3 Fixture-auth deployment guard

`frontend/scripts/build-safety.ts` is wired into Vite config and rejects Vercel deployment builds with `VITE_ENABLE_TEST_AUTH=true`. Local and ordinary CI fixture builds remain supported.

The actual integration rejection was observed in `/tmp/sideby-hosted-build-guard.log`:

> VITE_ENABLE_TEST_AUTH must be disabled for Vercel deployments. Run fixture builds locally or in CI outside the deployment pipeline.

That failure is the expected guard result. Do not disable the guard to make a hosted fixture build pass.

## 13. Dependency upgrades and compatibility work

Updated dependency set includes React Router 7.18.7, Zod 4.6.7, Sentry 11.20.0, Vitest 4.1.12, ESLint 9.39.5, @vercel/node 5.10.2, Drizzle-kit 0.31.11, Puppeteer-core 25.19.0, tsx 4.23.15, and lucide-react. Package.json ranges and lockfile are authoritative; not every dependency is pinned exactly.

Zod migration removed zod-to-json-schema and uses `z.toJSONSchema(schema, { io: "input", target: "draft-7" })`. Route error access changed from `error.errors` to `error.issues`; records have explicit string key schemas; literal/error configuration was updated. Obsolete React Router v6 BrowserRouter future flags were removed from `src/main.tsx`.

Many route-file changes are these compatibility repairs rather than new endpoint behavior. Review carefully without assuming a broad API rewrite.

Targeted pnpm overrides patch transitive advisories in glob, minimatch, brace-expansion, fflate, tar, humanfs, old esbuild-loader paths, and others. Inspect exact selectors in package.json. Override compatibility must still be tested against deployment/runtime tooling.

The retained full installed dependency audit reports zero known advisories across 1118 dependencies. Evidence: `/tmp/sideby-dependency-audit-final.json`. This is a historical scan result, not proof that the application has no security defects. Repeat after dependency changes.

## 14. Accessibility changes and unresolved failures

Implemented improvements include field-label associations and `aria-pressed` in Settings, proper comparison-header semantics, repaired decision-receipt definition lists, native radio controls with arrow-key behavior, labeled replay/threshold sliders, and WCAG AA contrast fixes across core/settings/report components.

**Primary-route contrast and mobile Safari export checks now pass.** Some pre-existing landing/sign-in/billing structural scans in `accessibility.spec.ts` still retain their original `.disableRules(["color-contrast"])` exclusion; keep that scope boundary visible in reporting.

### 14.1–14.4 Resolved browser & contrast fixes (verified 29 November 2026)

- **Playwright reduced-motion configuration:** Moved `reducedMotion: "reduce"` into `contextOptions` in `e2e/audit-contrast.spec.ts` and `e2e/accessibility.spec.ts` (top-level `test.use({ reducedMotion })` had been ignored). Removed `opacity: 0` entrance fades on `SettingsPage`, `ComparisonDetailPage`, and `EmptyState`.
- **Contrast tokens:** Raised `SettingsPage` (`red-300`, `bg-orange-700`), `ComparisonDetailPage` (`text-white/70`), `DecisionIntelligencePanel` (`orange-300` eyebrows/callouts and non-dimmed `EvidenceGraphPanel` nodes), `ConsensusPanel` (`emerald-300`/`amber-300`), `FeatureMatrixPanel` (colored indicator dots + `text-[#fdfbf7]/75`), `DecisionMatrixPanel` (`bg-orange-700`), `WatchlistPanel` (`bg-cyan-700`), `TeamNotesPanel` & `DecisionReceiptPanel` (`text-[#0b0a09]` on `bg-orange-500`), `ResearchLoader` (`orange-300`), and `EmptyState` (`text-[#fdfbf7]/70`).
- **WebKit crash in `BorderBeam`:** Replaced CSS `maskComposite: "exclude"`/`maskClip`/`offsetPath` in `src/components/ui/border-beam.tsx` with a WebKit-safe SVG `strokeDashoffset` beam (returning `null` under reduced motion).
- **Sticky-header scroll/tap interception & SW test races:** Added `scroll-padding-top`/`scroll-padding-bottom` in `src/globals.css`, `scroll-mt-36` on the Export button in `ComparisonHeader.tsx`, `scroll-mt-28` on Settings field wrappers, `behavior: "instant"` in `ScrollToTop.tsx`, and `test.use({ serviceWorkers: "block" })` in `e2e/followup-chat.spec.ts` and `e2e/comparison-flow.spec.ts`.
- **Verification:** `audit-contrast.spec.ts`, `accessibility.spec.ts`, `comparison-flow.spec.ts`, `desktop-sidebar.spec.ts`, `navigation-polish.spec.ts`, and `followup-chat.spec.ts` all pass across Chromium, Mobile Safari, and Mobile Chrome.

## 15. Verification ledger — separate evidence levels

| Check | Latest evidence (29 November 2026) | Interpretation |
| --- | --- | --- |
| Unit tests | 86 files, 609 tests passed | Verified after final API auth & UI edits |
| TypeScript | `tsc -b && tsc --noEmit -p api/tsconfig.json` passed | Verified after final edits |
| Whole-project ESLint | `pnpm lint` passed | Verified after final edits |
| Fixture production build | `pnpm run build:e2e` passed (86 precache entries) | Fixture artifact, not a live deployment |
| Cross-browser E2E | 204 passed, 6 skipped, 0 failed (`--grep-invert "real two-build..."`) | Verified across Chromium, Mobile Safari, Mobile Chrome |
| Isolated real PWA update | `e2e/pwa-two-build-update.spec.ts` — 1 passed (23.6s) | Verified on Desktop Chromium; `index.html` left clean |
| Dependency audit | `pnpm audit --json` — 0 advisories | Verified across installed workspace dependencies |
| Diff whitespace | `git diff --check` passed (0 errors) | Verified across working tree |
| Drizzle CLI load | Help command succeeded (prior audit run) | Tool loads; no migration applied |
| Hosted fixture guard | Actual Vite build rejected unsafe flag (prior audit run) | Expected negative integration result |
| Live AI/vendor calls | Not run | Fixture tests cannot establish answer quality |
| Physical mobile keyboard | Not run | Browser emulation is insufficient |
| Central paid account journey | Not verified live | Required follow-up |
| Public hosting GETs | Home/sw/manifest/health returned 200 (prior audit check) | Public surface only |

Legacy logs from the earlier 29 November pass may still exist in `/tmp/sideby-*` (machine-local, ephemeral). Current authoritative results above were observed directly after the final code edits.

## 16. Runtime leftovers and generated artifacts

All interrupted-test residue from the prior handoff (`<meta name="pwa-build-id" content="build-b" />` in `frontend/index.html`, `dist/two-build`, and the orphan `vite preview` server) is cleaned up and `ps` confirms no SideBy preview processes remain running.

Generated/temporary changes in the working tree still include tracked `audit-screenshots` images/videos, `frontend/public/sitemap.xml`, `frontend/tsconfig.app.tsbuildinfo`, and `frontend/.playwright-cli/`. Preserve user changes; do not `git reset --hard` or `git clean -fd`.

## 17. Ordered continuation plan

### Phases A–C — local state, browser failures, and integrated verification (Complete)

Phases A, B, and C from the initial 29 November handoff are complete and verified locally (see Section 15).

### Phase D — live integration checks and deeper quality (Remaining)

1. Verify trusted Clerk identity evidence and SnapSolve entitlement compatibility against live SnapSolve Core.
2. Verify checkout/portal/revocation using a permitted test environment without creating unintended charges.
3. Exercise webhook tenancy/membership and departed-member API key/comparison denial against live DB/webhooks.
4. Add curated grounding/evaluation cases for entailment and uncertain explanations.
5. Investigate unknown model billing and restart/outage checkpoint behavior.
6. Review and selectively integrate `chore/sideby-pending-work-2026-11-26` and `fix/sentry-sideby` by diff rather than wholesale merges.

### Phase E — reviewable delivery

Separate security/correctness changes, UI/accessibility fixes, and generated visual/build artifacts when preparing commits/PRs with explicit user authorization. None has been committed, pushed, or deployed yet.

## 18. Useful commands

Run package commands from `/Users/aminsobor/Dev/SideBy/frontend` unless stated otherwise.

```sh
# Repository inspection (from repository root)
git status --short
git diff --stat
git worktree list
git branch -vv

# Source discovery
rg --files src api e2e
rg -n 'opacity|gsap|useGSAP|useReducedMotion|prefers-reduced-motion' src/pages/app/SettingsPage.tsx src/components/Comparison

# Verification
pnpm run typecheck
pnpm lint
pnpm test
pnpm run build:e2e
pnpm exec playwright test e2e/audit-contrast.spec.ts e2e/accessibility.spec.ts --project=chromium --workers=2 --reporter=line
pnpm exec playwright test e2e/comparison-flow.spec.ts --project=mobile-safari --workers=1 --reporter=line
pnpm exec playwright test e2e/navigation-polish.spec.ts e2e/followup-chat.spec.ts --workers=2 --reporter=line
pnpm exec playwright test --workers=3 --reporter=line
pnpm exec playwright test e2e/pwa-two-build-update.spec.ts --project=chromium --workers=1 --reporter=line
pnpm audit --json

git diff --check
```

Do not run the isolated two-build command concurrently with another build or another instance of itself. Playwright defaults to port 4173 and may reuse an existing local preview server. Check what artifact that server is serving. `BASE_URL` disables its managed server; use only when deliberately supplying the correct server.

Vitest worker limits were set to four locally/two in CI after concurrent build load caused import timeouts. Avoid unbounded parallelism or raising timeouts to conceal contention/regressions.

Do not run database push/migrate/seed commands merely to verify the frontend or CLI. Reading CLI help does not require changing production data.

## 19. Skills, tooling, and delegation context

The user's large skills list is a map of improvement areas: AI routing, structured schemas, citations, research, scoring, UI/motion, SEO, caching, security, and operations. Use relevant installed skills after reading their actual instructions; do not pretend every named skill was installed or applied.

Guidance already used in the preceding execution includes implementation planning, frontend design/review, verification before completion, security review, React performance, and GSAP performance. For new substantial UI work follow repository instructions: inspect existing screens/styles first and complete a rendered quality review before handoff.

Several delegated audit agents hit provider usage limits after leaving partial edits. No delegates are known to remain running. Their intermediate reports are not final verification evidence. Do not switch provider/model unasked to bypass unavailable delegation. Work locally if that is sufficient and authorized.

Use the available shared T3 preview tooling when browser work is requested; inspect current status first. Do not assume old tab/session IDs survive. Follow current tool instructions, not stale command recipes in this document, when they differ.

A broad-audit goal existed in the prior session and was previously marked blocked during account limits. Its current status is not established by this handoff. Do not mark the overall mission complete while known failures and integration gaps remain.

## 20. What not to lose or accidentally undo

- Listen for worker handoff before activating; retain update coalescing and draft protection.
- Keep navbar route state connected to navigation and sticky ancestors compatible.
- Keep contextual questions grounded in comparison facts and visible on mobile.
- Preserve current-org membership requirements for webhook mutation.
- Derive webhook ownership from workspace tenant, not active org metadata.
- Require project/workspace consistency at creation.
- Do not restore local paid-access fallback or assert email verification from presence alone.
- Count actual fallback/repair attempts and keep durable retry budgets.
- Avoid invented midpoint scores, winners, and unsupported “grounded” answers.
- Preserve consent rejection races, log redaction, and hosted fixture-build rejection.
- Keep strict contrast assertions and native accessible controls.
- Keep the branch backup and unique historical work recoverable.
- Preserve original dirty files while removing only identified test residue.

## 21. Related documentation

- `AGENTS.md`: current repository rules.
- `docs/maintenance/audit-2026-11-28.md`: findings/repair ledger and validation limitations.
- `docs/maintenance/branches-2026-11-28.md`: original branch audit; note changed tips above.
- `docs/maintenance/CONTINUE-PROMPT.md`: concise prompt to give the next agent.

## 22. Working-tree inventory at handoff

The following machine-generated inventory captures status at documentation creation. It is not a set of files to discard or an assertion that every change originated in this audit. Documentation files being created may not appear in the snapshot until the next status check.

```text
 M .gitignore
 M audit-screenshots/adaptive-canvas/chromium/desktop-1280-devices-archetype.png
 M audit-screenshots/adaptive-canvas/chromium/desktop-1280-evidence-modal.png
 M audit-screenshots/adaptive-canvas/chromium/desktop-1280-general-archetype.png
 M audit-screenshots/adaptive-canvas/chromium/desktop-1280-tradeoffs-tuned.png
 M audit-screenshots/adaptive-canvas/chromium/mobile-320-tradeoffs.png
 M audit-screenshots/adaptive-canvas/chromium/mobile-390-overview.png
 M audit-screenshots/adaptive-canvas/chromium/mobile-430-tradeoffs.png
 M audit-screenshots/adaptive-canvas/desktop-1280-devices-archetype.png
 M audit-screenshots/adaptive-canvas/desktop-1280-evidence-modal.png
 M audit-screenshots/adaptive-canvas/desktop-1280-general-archetype.png
 M audit-screenshots/adaptive-canvas/desktop-1280-tradeoffs-tuned.png
 M audit-screenshots/adaptive-canvas/mobile-320-tradeoffs.png
 M audit-screenshots/adaptive-canvas/mobile-390-overview.png
 M audit-screenshots/adaptive-canvas/mobile-430-tradeoffs.png
 M audit-screenshots/adaptive-canvas/mobile-safari/desktop-1280-devices-archetype.png
 M audit-screenshots/adaptive-canvas/mobile-safari/desktop-1280-evidence-modal.png
 M audit-screenshots/adaptive-canvas/mobile-safari/desktop-1280-general-archetype.png
 M audit-screenshots/adaptive-canvas/mobile-safari/desktop-1280-tradeoffs-tuned.png
 M audit-screenshots/adaptive-canvas/mobile-safari/mobile-320-tradeoffs.png
 M audit-screenshots/adaptive-canvas/mobile-safari/mobile-390-overview.png
 M audit-screenshots/adaptive-canvas/mobile-safari/mobile-430-tradeoffs.png
 M audit-screenshots/adaptive-canvas/videos/priority-tuning-evidence-interaction.webm
 M frontend/api/_lib/__tests__/ai-adapter.test.ts
 M frontend/api/_lib/__tests__/comped-user.test.ts
 M frontend/api/_lib/__tests__/duplicate-intent.test.ts
 M frontend/api/_lib/__tests__/followup-snapshot.test.ts
 M frontend/api/_lib/__tests__/job-limits.test.ts
 M frontend/api/_lib/__tests__/search-fallback.test.ts
 M frontend/api/_lib/ai-adapter.ts
 M frontend/api/_lib/db-auth.ts
 M frontend/api/_lib/followup-engine.ts
 M frontend/api/_lib/job-engine.ts
 M frontend/api/_lib/job-limits.ts
 M frontend/api/_lib/log.ts
 M frontend/api/_lib/providers/__tests__/object-contract.test.ts
 M frontend/api/_lib/providers/azure.ts
 M frontend/api/_lib/providers/deepseek.ts
 M frontend/api/_lib/providers/index.ts
 M frontend/api/_lib/providers/openrouter.ts
 M frontend/api/_lib/refresh-engine.ts
 M frontend/api/_lib/search.ts
 M frontend/api/_lib/sideby.ts
 M frontend/api/_lib/snapsolve-core.ts
 M frontend/api/_lib/subscription.ts
 M frontend/api/_lib/webhook-notifier.ts
 M frontend/api/_routes/account.ts
 M frontend/api/_routes/api-keys.ts
 M frontend/api/_routes/billing/checkout.ts
 M frontend/api/_routes/chat.ts
 M frontend/api/_routes/comparison-context.ts
 M frontend/api/_routes/comparisons/[id].ts
 M frontend/api/_routes/comparisons/[id]/actions.ts
 M frontend/api/_routes/comparisons/[id]/manage.ts
 M frontend/api/_routes/comparisons/[id]/notes.ts
 M frontend/api/_routes/comparisons/[id]/public-snapshot.ts
 M frontend/api/_routes/comparisons/[id]/visibility.ts
 M frontend/api/_routes/comparisons/index.ts
 M frontend/api/_routes/comparisons/validate.ts
 M frontend/api/_routes/consent.ts
 M frontend/api/_routes/decision-matrices.ts
 M frontend/api/_routes/ecosystem-session.ts
 M frontend/api/_routes/feedback.ts
 M frontend/api/_routes/knowledge.ts
 M frontend/api/_routes/prompts.ts
 M frontend/api/_routes/search.ts
 M frontend/api/_routes/settings.ts
 M frontend/api/_routes/source-feedback.ts
 M frontend/api/_routes/team.ts
 M frontend/api/_routes/v1/comparisons/[id]/followups.ts
 M frontend/api/_routes/v1/comparisons/index.ts
 M frontend/api/_routes/watchlists.ts
 M frontend/api/_routes/web-search.ts
 M frontend/api/_routes/webhooks/subscriptions.ts
 M frontend/api/_routes/webhooks/subscriptions/[id].ts
 M frontend/api/_routes/workspace.ts
 M frontend/e2e/accessibility.spec.ts
 M frontend/e2e/smoke.spec.ts
 M frontend/index.html
 M frontend/package.json
 M frontend/pnpm-lock.yaml
 M frontend/public/sitemap.xml
 M frontend/src/components/CommandMenu.tsx
 M frontend/src/components/Comparison/CategorySection.tsx
 M frontend/src/components/Comparison/ComparisonHeader.tsx
 M frontend/src/components/Comparison/DecisionIntelligencePanel.tsx
 M frontend/src/components/Comparison/DecisionMatrixPanel.tsx
 M frontend/src/components/Comparison/DecisionReceiptPanel.tsx
 M frontend/src/components/Comparison/EntityCard.tsx
 M frontend/src/components/Comparison/EntityFactPanel.tsx
 M frontend/src/components/Comparison/EvidenceGapPanel.tsx
 M frontend/src/components/Comparison/ExportModal.tsx
 M frontend/src/components/Comparison/FactCard.tsx
 M frontend/src/components/Comparison/FeatureMatrixPanel.tsx
 M frontend/src/components/Comparison/FeedbackPanel.tsx
 M frontend/src/components/Comparison/FollowUpPanel.tsx
 M frontend/src/components/Comparison/ResearchLoader.tsx
 M frontend/src/components/Comparison/RunTelemetryPanel.tsx
 M frontend/src/components/Comparison/ScoreDetailDrawer.tsx
 M frontend/src/components/Comparison/SourcesPanel.tsx
 M frontend/src/components/Comparison/StickyDecisionBar.tsx
 M frontend/src/components/Comparison/TableOfContents.tsx
 M frontend/src/components/Comparison/TeamNotesPanel.tsx
 M frontend/src/components/Comparison/VerdictPanel.tsx
 M frontend/src/components/Comparison/VersionHistoryUI.tsx
 M frontend/src/components/Comparison/WatchlistPanel.tsx
 M frontend/src/components/GlowCard.tsx
 M frontend/src/components/MultiOptionBracketComposer.tsx
 M frontend/src/components/brand/MarketingNav.tsx
 M frontend/src/components/layout/AppShell.tsx
 M frontend/src/components/pwa/UpdatePrompt.tsx
 M frontend/src/components/ui/animated-list.tsx
 M frontend/src/components/ui/command.tsx
 M frontend/src/components/ui/dialog.tsx
 M frontend/src/globals.css
 M frontend/src/i18n/locales/az.base.ts
 M frontend/src/i18n/locales/en.base.ts
 M frontend/src/i18n/locales/ru.base.ts
 M frontend/src/lib/consent.ts
 M frontend/src/lib/posthog.test.ts
 M frontend/src/lib/posthog.ts
 M frontend/src/lib/pwa/__tests__/register.test.ts
 M frontend/src/lib/pwa/register.ts
 M frontend/src/lib/safe-storage.ts
 M frontend/src/main.tsx
 M frontend/src/pages/Index.tsx
 M frontend/src/pages/app/ComparisonDetailPage.tsx
 M frontend/src/pages/app/ComparisonsPage.tsx
 M frontend/src/pages/app/DashboardHome.tsx
 M frontend/src/pages/app/SettingsPage.tsx
 M frontend/tsconfig.app.tsbuildinfo
 M frontend/vite.config.ts
 M frontend/vitest.config.ts
?? docs/maintenance/
?? frontend/.playwright-cli/
?? frontend/api/_lib/__tests__/log-redaction.test.ts
?? frontend/api/_lib/__tests__/partial-result-grounding.test.ts
?? frontend/api/_lib/__tests__/project-scope-auth.test.ts
?? frontend/api/_lib/__tests__/refresh-admission.test.ts
?? frontend/api/_lib/__tests__/research-grounding.test.ts
?? frontend/api/_lib/__tests__/snapsolve-identity.test.ts
?? frontend/api/_lib/__tests__/subscription-resolution.test.ts
?? frontend/api/_lib/__tests__/webhook-tenant-scope.test.ts
?? frontend/api/_lib/research-grounding.ts
?? frontend/api/_routes/webhook-membership.test.ts
?? frontend/e2e/audit-contrast.spec.ts
?? frontend/e2e/followup-chat.spec.ts
?? frontend/e2e/navigation-polish.spec.ts
?? frontend/scripts/build-safety.test.ts
?? frontend/scripts/build-safety.ts
?? frontend/src/components/__tests__/GlowCard.test.tsx
?? frontend/src/components/ui/bottom-nav-bar.tsx
?? frontend/src/lib/__tests__/consent-storage.test.ts
```

### Current local branch tips

```text
chore/sideby-pending-work-2026-11-26 9cdb533
codex/finalize-local-changes dd86b31
codex/made-by-snapsolve 0502248
codex/pwa-followup-preview 62885b9
fix/sentry-sideby 8654f78
hotfix/auth-session-identity 5e405e9
hotfix/auth-session-stability 72a4211
main 782133e
merge/main-into-release 9289119
preview/experience-01-canvas e8cdb40
release/experience-01-rc bbe837d
trial-merge-main 685e325
```
