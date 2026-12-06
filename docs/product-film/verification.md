# Product film verification

Verified locally with Ego Lite on 9 November 2026.

- Remotion video lint and TypeScript: passed. `remotion versions` reports all packages aligned at 4.0.542.
- Frontend TypeScript: passed. Targeted ESLint of the player, hero and integration: passed.
- Frontend production build, sitemap/SEO checks and service worker build: passed; web media included in `dist/media`.
- Reviewed decoded frames at 2, 8, 12, 18, 24 and 28 seconds from both rendered MP4s. All six scenes fit both layouts. Portrait content stays inside social safe areas.
- `/` at 1440×1000 and 390×844: screenshots inspected, no horizontal overflow, correct wide/portrait media selected.
- Browser playback console check: no captured exceptions or error-level log events.
- Player verified: click play, pause, pointer seeking to 18.2 seconds, mute/unmute, K keyboard shortcut, desktop fullscreen enter/exit, end and replay. Native media duration 30.016 seconds; no media errors. Portrait web file 720×1280; wide web file 1280×720. No autoplay; `preload=none`.
- Reduced motion emulated: video remains paused and autoplay is false; no horizontal overflow. Player loading failure provides an explanatory message and a direct file link.
- “Try your own comparison” reaches the composer. Filling both options and submitting preserves the query in the sign-in return URL.

Source/provenance: the composer image is a real local UI capture. Research/evidence/scoring scenes are labeled illustrative; no full live backend run was recorded because the public sample result route was unavailable. A production AI job and native iOS Safari were not tested. No production deployment or social posting was performed.

Review captures/contact sheets are under the repository's local `output` folder; source masters are under `videos/sideby-launch/out`. Reproduction instructions and social caption are in `videos/sideby-launch/README.md`.
