# Experience expansion — working checklist (started 2026-12-18)

Branch: `feat/experience-overhaul`. Baseline: typecheck + lint pass, 1,374 unit tests pass,
main chunk 1,020 KB (302 KB gzip), 2.6–3.6 MB decoded JS per app page, CLS 0.705 on result @768px.
Rules: never write to the database in `.env` (it matches production). Test against mocks.
Screenshots/vitals: `frontend/scripts/visual-audit.mjs`.

## P0 — reliability
- [ ] Firecrawl timeout/network error fails whole extraction step
- [ ] Search provider cooldown can leave zero providers tried
- [ ] Orphan recovery inherits old clock → instant "time guardrail" failure
- [ ] Retries resume completed AI stages instead of re-running (checkpoint memo)
- [ ] Completion/failure writes an in-app inbox row (push optional)
- [ ] Orphan/max-retry failures notify
- [ ] Device pruning has no ORDER BY
- [ ] Server VAPID key preferred over build-time key
- [ ] Transient push errors retried; urgency high for results
- [ ] Service worker re-subscribes on `pushsubscriptionchange`
- [ ] Localized push/inbox copy

## P1 — search and research initiation (≥15)
## P1 — results and visualization (≥15)
## P1 — motion (≥8), sidebar/history (≥5), mobile/PWA (≥7)
## P2 — i18n audit, performance, security tests, verification, report

(Numbered improvement list with file locations is maintained in `25_EXPANSION_REPORT.md`.)
