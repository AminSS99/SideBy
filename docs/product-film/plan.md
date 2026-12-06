# SideBy product film

Goal: explain SideBy in a 30-second, sound-off-friendly product story, provide 1080×1920 and 1920×1080 social files, and make the film playable in the mobile and desktop homepage hero.

Existing code inspected: `frontend/src/pages/Index.tsx` (hero + `beginComparison`), `ComparisonComposer.tsx` (two options + decision context), `landing/ResearchPreviewCard.tsx` (pipeline illustration), `config/brand.ts` (brand/domain), `scripts/generate-homepage.mjs` (static intro before React). Preserve all pre-existing edits.

Visual direction: existing SideBy palette (#070605 canvas, #161412 surface, #fffaf1 type, #fb923c SideBy orange, #0891b2 comparison blue). Georgia display + system sans for UI. One decision unfolds across six scenes; source links and paired columns carry the identity. Wide film uses a title beside the demonstration; portrait stacks the same story with generous social safe areas. Avoid shrinking a desktop recording into a phone frame.

Ordered implementation:
1. Create isolated `videos/sideby-launch` Remotion project and open Studio before authoring. Install the requested project-local Remotion skills.
2. Capture the actual composer with Ego Lite. Use clearly labeled illustrative research, evidence and verdict scenes; no invented live run, research timing, ratings, testimonials or success metrics.
3. Author editable 30fps scenes: decision overload (0–4s), brief (4–10s), research (10–15s), evidence (15–21s), trade-offs (21–26s), SideBy / SnapSolve CTA (26–30s). Register separate wide and portrait compositions. Render social files and optimized web encodes/posters.
4. Add `ui/video-player.tsx`, adapted from the supplied reference with accessible controls, native media state, keyboard shortcuts, touch access, seek, volume, fullscreen and failure fallback. Reuse existing Tailwind tokens and dependencies. Add `landing/ProductDemo.tsx` beside the existing hero copy; preserve composer and submit journey.
5. Verify the film at scene boundaries and in both formats. Typecheck/build frontend and lint/typecheck video. Browser review at 390px and 1440px; play/pause/seek/mute/replay, keyboard, reduced motion, source loading, no horizontal overflow, and composer auth redirect.

Acceptance: actual playable video and posters load locally; no autoplay or sound without user action; mobile has legible portrait framing; independent downloadable social exports; Studio stays available; hero comparison submission still works. Social publication and production deployment are outside this request.
