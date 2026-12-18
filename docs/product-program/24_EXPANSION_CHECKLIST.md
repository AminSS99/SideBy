# Experience expansion — working checklist (started 2026-12-18)

Branch: `feat/experience-overhaul`. Baseline: typecheck + lint pass, 1,374 unit tests pass,
main chunk 1,020 KB (302 KB gzip), 2.6–3.6 MB decoded JS per app page, CLS 0.705 on result @768px.
Rules: never write to the database in `.env` (it matches production). Test against mocks.
Screenshots/vitals: `frontend/scripts/visual-audit.mjs`.

## P0 — reliability
- [x] Firecrawl timeout/network error fails whole extraction step
- [x] Search provider cooldown can leave zero providers tried
- [x] Orphan recovery inherits old clock → instant "time guardrail" failure
- [x] Retries resume completed AI stages instead of re-running (checkpoint memo)
- [x] Completion/failure writes an in-app inbox row (push optional)
- [x] Orphan/max-retry failures notify
- [x] Device pruning has no ORDER BY
- [x] Server VAPID key preferred over build-time key
- [x] Transient push errors retried; urgency high for results
- [x] Service worker re-subscribes on `pushsubscriptionchange`
- [x] Localized push/inbox copy

## P1 — done (numbered list in `25_EXPANSION_REPORT.md`)
- [x] Search and research initiation (19)
- [x] Results and visualization (19)
- [x] Motion (8), sidebar/history (9), mobile/PWA (8)

## P2
- [x] i18n strings, lazy locales, bundle, layout shifts
- [x] Comparison isolation tests, dependency advisories
- [x] Unit, typecheck, lint, build, browser tests, before/after screenshots, report

## Open
- [ ] Physical iPhone, real push delivery, real AI and search providers
- [ ] Rename, archive, duplicate, saved searches
- [ ] Icon chunk (about 397 KB) loads in full at startup
- [ ] Intermittent discovery opt-out test; WebKit keyboard-focus test fails (both also on `main`)
- [ ] Model routing, contradiction detection, new chart types
