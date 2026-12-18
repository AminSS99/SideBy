# SideBy experience expansion — report

Branch `feat/experience-overhaul` (local commits on top of `main`; nothing pushed or deployed).
All browser checks used a test-auth build with mocked APIs. No real AI, search, push or database
call was made, and nothing was tested on a physical phone.

## 1. Summary

- Research that fails part-way now resumes from the last completed AI stage, and finishing or
  failing always leaves an inbox entry, with push as an extra.
- Search accepts plain questions, suggests entities with marks, offers Standard or Deep depth,
  shows live sources, and can be stopped and resumed.
- Results open on a head-to-head board built only from stored scores and cited facts. Made-up
  placeholder scores (68 / 82 / 54) that the decision panel showed for unscored results are gone.
- Research is reachable from the sidebar, drawer, command palette and comparison library.
- Main JavaScript chunk: 1,020 KB (302 KB gzip) to 671 KB (212 KB gzip). `pnpm audit --prod`: 7 advisories to none.

Paths below are under `frontend/`.

## 2 and 3. UI/UX and search improvements

### Search and research initiation

| # | Improvement | Where |
|---|---|---|
| 1 | Entity autocomplete with brand marks | `src/components/composer/EntityCombobox.tsx` |
| 2 | Matches aliases and Cyrillic spellings | `src/lib/entities/catalog.ts` |
| 3 | Keyboard navigation of suggestions (ARIA combobox) | `EntityCombobox.tsx` |
| 4 | Second field suggests peers of the first choice | `EntityCombobox.tsx` |
| 5 | "Did you mean" spelling correction | `catalog.ts`, `ComparisonComposer.tsx` |
| 6 | Plain questions become options plus context | `src/lib/entities/naturalQuery.ts` |
| 7 | Three or four options offer pairwise research | `ComparisonComposer.tsx` |
| 8 | Already-researched pair offers to open it | `ComposerExtras.tsx` |
| 9 | Recent pairs, first tab of the ideas block so they never push the page | `ComposerExtras.tsx` |
| 10 | Priority chips that follow the category | `ComposerExtras.tsx` |
| 11 | Standard or Deep research, remembered | `ComposerExtras.tsx`, `src/lib/research.ts` |
| 12 | Example questions by category | `ComposerExtras.tsx` |
| 13 | One-line preview of what will be researched, and clear all | `ComparisonComposer.tsx` |
| 14 | Shortcuts: `/`, Cmd/Ctrl+Enter, Alt+S | `ComparisonComposer.tsx` |
| 15 | A failed start keeps the input and offers retry | `ComparisonComposer.tsx` |
| 16 | Offline notice; submit disabled | `ComparisonComposer.tsx` |
| 17 | Sources appear while research runs | `ResearchLoader.tsx` |
| 18 | Stop research, resume later | `ResearchLoader.tsx`, `manage.ts` |
| 19 | Elapsed time survives reload | `ResearchLoader.tsx` |

### Results and visualisation

All in `src/components/Comparison/compare/` with arithmetic in `src/lib/compare/score.ts`.

| # | Improvement |
|---|---|
| 20 | Head-to-head header with weighted scores |
| 21 | Win / even / win split bar |
| 22 | Diverging bars per dimension |
| 23 | "Where each one wins" |
| 24 | Tipping points: which priority would change the leader |
| 25 | "Real differences only" filter |
| 26 | Sort by research order, biggest gap or your priorities |
| 27 | Star a priority; scores recalculate and the choice is remembered |
| 28 | Rows expand to cited facts side by side |
| 29 | One-sided evidence is labelled and left unscored |
| 30 | Fact count and confidence per side |
| 31 | Facts changed by a refresh show the previous value |
| 32 | Copy a fact with its source |
| 33 | Share summary |
| 34 | CSV export, safe against spreadsheet formulas |
| 35 | Option names stay visible while scrolling |
| 36 | Measured research counts (pages, sources, facts, corroboration) |
| 37 | Source map by site with previews |
| 38 | Placeholder scores removed from the decision panel |

### Motion

Built on the existing tokens in `src/lib/motion.ts`; all respect reduced motion.

| # | Improvement |
|---|---|
| 39 | Measured numbers count up once when first seen |
| 40 | Bars draw as they scroll into view (GSAP ScrollTrigger) |
| 41 | Rows glide to their new order (GSAP Flip) |
| 42 | Fact panels expand smoothly |
| 43 | Split bar rebalances when priorities change |
| 44 | Progress rings on running research |
| 45 | Star press and boost feedback |
| 46 | Fact cards, source lists and the connection banner ease in |

The loader's decorative scanline and HUD rings were removed.

### Sidebar, navigation and history

| # | Improvement | Where |
|---|---|---|
| 47 | "Researching now" with live progress | `src/components/layout/ResearchNav.tsx` |
| 48 | Pinned comparisons with one-tap pin | `ResearchNav.tsx` |
| 49 | Recent list with marks and stopped/failed states | `ResearchNav.tsx` |
| 50 | Filter by name, folder or tag | `ResearchNav.tsx` |
| 51 | Command palette opens on recent work | `CommandMenu.tsx` |
| 52 | Comparison library grouped by period | `ComparisonsPage.tsx` |
| 53 | Run again | `ComparisonsPage.tsx` |
| 54 | Delete with confirmation | `ComparisonsPage.tsx`, `manage.ts` |
| 55 | One shared poll; research pill sits under dialogs | `src/lib/research-feed.ts` |

### Mobile and PWA

| # | Improvement | Where |
|---|---|---|
| 56 | "Notify me when ready" with per-platform guidance | `NotifyWhenReady.tsx` |
| 57 | Swipe between result tabs | `src/lib/swipe.ts` |
| 58 | One option's facts at a time on phones | `CompareBoard.tsx` |
| 59 | Native share sheet | `CompareBoard.tsx` |
| 60 | Research in the phone drawer | `AppShell.tsx` |
| 61 | Offline and back-online banner | `ConnectionStatus.tsx` |
| 62 | Shared text opens the composer (Chromium only) | `src/lib/pwa/manifest.ts` |
| 63 | App shortcuts now open what their names say | `manifest.ts` |

## 4. AI research pipeline

- Deep depth: more queries, sources, pages and fact tokens, at two usage credits.
- Research statistics are measured in `api/_lib/research-stats.ts`; "corroborated" means one
  dimension backed by at least two different sites.
- Checkpoints (`ai-checkpoint.ts`, Redis, 1 h) replay completed AI calls on retry.
- A cooling search provider is tried last rather than skipped; one transient retry; extraction
  timeouts no longer fail the step; source order is deterministic.
- Stopped research spends nothing further and is not retried.
- Result translation translates each distinct string once.

Not changed: model routing between providers, contradiction detection, and source ranking.

## 5. Notifications

- Outcome always written to the in-app inbox, including max-retry and orphaned jobs.
- Localised push copy; one retry on 429/5xx; high urgency for results.
- Device pruning is now ordered; the server VAPID key takes precedence over the build-time one.
- The service worker re-subscribes on `pushsubscriptionchange`.
- The bell refreshes as soon as research stops running.

States distinguished: stored in inbox, and accepted by the push service. Web Push gives no
delivery or read confirmation, so none is claimed.

## 6. Backend and database

No schema change or migration. New `stop` and `delete` actions on
`/api/comparisons/:id/manage`; delete is limited to the person who ran the research. History and
job responses gained `createdAt`, `depth` and `stopped`.

## 7. Security

- `api/_routes/comparison-isolation.test.ts` runs the real handlers on an in-memory Postgres:
  other accounts and departed organisation members cannot read or change private comparisons.
  Removing the delete ownership check makes it fail.
- vite, dompurify, cross-spawn and terser moved past published advisories.
- CSV export neutralises formula cells.

Remaining risks: the isolation tests cover comparison read, history and manage, not every route;
the CSP still allows images from any HTTPS host; no penetration test was performed.

## 8. Mobile and PWA

See items 56 to 63. iOS does not support share targets or vibration, and push there needs the app
added to the Home Screen.

## 9. Screenshots

Before and after sets at 375, 390, 430, 768, 1280 and 1440 px for the composer, a result, a
running job and history, with `metrics.json`:

- `frontend/output/visual-audit-before/`
- `frontend/output/visual-audit-after/`

Both folders are ignored by git. Regenerate with `scripts/visual-audit.mjs` against a test-auth
build. Full-page captures of long result pages show blank stretches because off-screen sections
have not rendered; scrolling the page screen by screen shows them all.

## 10. Performance

Lab measurements on one Mac, mocked APIs, six viewports loaded in parallel. They are not
real-user figures, and INP was not measured.

| Measure | Before | After |
|---|---|---|
| Main chunk | 1,020 KB (302 gzip) | 671 KB (212 gzip) |
| JavaScript decoded, composer and history | about 2,665 KB | about 2,355 KB |
| JavaScript decoded, result and running | 3,591 KB | 3,302 KB |
| Worst layout shift (result at 768 px) | 0.705 | 0.001 |
| Worst layout shift anywhere | 0.705 | 0.016 (history at 768 px) |
| Largest contentful paint, range | 232 to 1,984 ms | 212 to 1,692 ms |

Paint times vary by a second or more between runs, so no speed-up is claimed from them. The layout
and bundle changes are repeatable.

## 11. Tests

| Check | Result |
|---|---|
| Typecheck | pass |
| Lint | 0 errors, 4 fast-refresh warnings |
| Unit tests | 1,448 pass (611 app, 837 API); 1,374 at the start |
| Production build, SEO lint, 42 public pages | pass |
| `pnpm audit --prod` | no known vulnerabilities (7 before) |
| Translation keys | no missing Azerbaijani or Russian keys |

Browser tests, final full run:

| Browser | Passed | Failed | Skipped |
|---|---|---|---|
| Desktop Chromium | 134 | 0 | 0 |
| Android emulation (Pixel 5) | 131 | 0 | 2 |
| iPhone emulation (WebKit, iPhone 14) | 125 | 2 | 6 |

The two iPhone-emulation failures:

- Discovery keyboard focus: fails 6 of 6 times both here and on `main`.
- Adaptive canvas "restore baseline": failed once under full load, then passed 12 of 12 here and
  12 of 12 on `main`.

The discovery opt-out test is also intermittent, including on `main`. End-to-end specs changed
because the composer inputs are now comboboxes, a date appears in two places, and the idle-toast
test skipped the clock before its data had loaded.

Not run end to end: the example comparisons in the request (iPhone vs Samsung, Neon vs Supabase vs
Turso and so on). They need real AI and search providers, which were not called.

## 12. New dependencies

Development only: `@electric-sql/pglite` and `@electric-sql/pglite-pgvector`, so isolation tests
run real SQL without a database. No new runtime dependency.

## 13. Environment variables

No new variables. Relevant existing names: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
`VAPID_SUBJECT`, `VITE_VAPID_PUBLIC_KEY`, `REDIS_URL`, `DATABASE_URL`, `DEEPSEEK_API_KEY`,
`GEMINI_API_KEY`, `TAVILY_API_KEY`, `EXA_API_KEY`, `FIRECRAWL_API_KEY`.

Added after this report: `KEENABLE_API_KEY` (optional). With it set, Keenable search is tried
right after Tavily (`api/_lib/search.ts`).

Added after this report: logos are found on demand (`api/_lib/logo-resolver.ts`,
`GET /api/logos?name=…&with=…`). A model names the brand, the image comes from Wikidata or the
brand's own site, and Gemini inspects it. An image Gemini could not inspect is shown only when its
source is tied to the brand, and is kept for a day instead of permanently. Optional caps:
`LOGO_RESOLVES_PER_DAY`, `LOGO_RESOLVES_PER_VISITOR_PER_DAY`, `LOGO_VISION_DAILY_CAP`. This
replaces the fixed logo list.

## 14. Deployment

1. `pnpm install` (lockfile changed).
2. Deploy as usual; there is no database migration.
3. Installed apps pick up the new service worker through the existing update prompt. New manifest
   shortcuts and share target appear when the browser refreshes the manifest.
4. Cached translations use a new key, so each result is translated once more on first view.

## 15. Limitations and unverified

- Not verified: physical iPhone or Android, real push delivery, real provider behaviour, Deep
  research cost and duration, production data, real-user performance.
- Not built: rename (needs a title column), archive, duplicate, saved searches, new
  radar/price/history charts beyond the existing ones, cost-of-ownership and image galleries.
- No new external logo or image provider was integrated; marks come from the built-in catalogue
  and the existing image backfill.
- No new component library was added, and the listed component sites were not evaluated one by
  one. The `web-design-guidelines`, `webapp-testing` and
  `gsap-react` skills were not installed here.
- The icon bundle (about 397 KB) still loads in full at startup; splitting it needs the icon
  barrel to be broken up.
