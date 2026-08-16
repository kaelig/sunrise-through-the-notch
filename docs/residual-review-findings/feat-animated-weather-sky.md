# Residual Review Findings

Source: ce-code-review run 20260815-085559-75bb1525 (branch `feat/animated-weather-sky`, reviewed through commit `a156132` plus the working tree; review artifacts at `/tmp/compound-engineering-501/ce-code-review/20260815-085559-75bb1525/`). Verdict: Ready with fixes. 8 of 10 validated findings were applied in `fix(review)` commit `fe1d030`; the items below remain open. No tracker sink exists (no git remote, no documented tracker), so this committed file is the durable record.

## Residual Review Findings

- **P1 — `src/scene.ts:302` — scene.ts crosses 1000 lines; createScene is a 930-line factory** (maintainability, confidence 100, `manual`). No sink available — recorded here verbatim. The file grew from 558 to 1232 lines across the feature. Suggested split along three seams that already take explicit arguments: (1) `src/lib/star-field.ts` — `starField()`, the field constants, and `fieldTurn`/`intoField` with `lightT`/`lightFloor` passed as parameters; (2) `src/scene-clouds.ts` — the cloud-deck construction behind `createCloudDecks()`; (3) `src/scene-ambient.ts` — the ambient block behind `createAmbient(...)` returning `setReducedMotion`/`destroy`. Roughly 330 lines out, each piece independently testable.
- **P2 — `src/scene.ts:1094` — scene leaks a document listener and a perpetual timer; no teardown** (maintainability + julik-frontend-races + correctness, confidence 100, `gated_auto`; unapplied because the fix adds a new public API member). The `visibilitychange` listener, the media-query change listener, and the self-re-arming streak timer are registered at construction with no `destroy()` on `SceneView`; `src/main.test.ts` mounts twice and every scene built in tests stays subscribed to the shared document. Suggested fix: named handlers + `destroy(): void` (remove both listeners, `suspendStreaks()`, clear `reducedMotionListeners`), optional `removeEventListener` on `SceneMediaQuery`, `afterEach` teardown in the scene/scrubber tests. Combines naturally with the P1 split above (the ambient seam already returns `destroy`).

## Pre-existing (not this diff's, recorded for later)

- **P2 — `netlify/functions/verdict.mts:87` — invalid-date 400s bypass the CDN**, so bad-date abuse costs function invocations rather than cache hits (adversarial; validator confirmed the branch is unchanged since the merge base). Suggested when touched next: return the 400 with `cacheHeaders(3600)` — the body is generic by design, so one cached entry serves every invalid date on that key.

## Advisory observations (report-only)

- `isVerdictPayload` does not deep-validate `outlook.layers` numbers; `clamp01` degrades hostile values but nothing pins it (suggested: NaN-safe clamp + numeric validation mirroring `src/lib/weather.ts`).
- Payload freshness: `generatedAt` is never read; a tab restored much later paints stale weather as live (suggested ~90-minute budget in `getMorning`).
- `cloud-sky.ts` `reachFor` assumes evenly spaced sky stops; `styles.css` places them at 0/0.34/0.62/0.86/1 — sound today by coincidence (suggested: export the real offsets and pin them in the contrast test).
- `fieldTurn`'s pivot solve is recomputed per frame though it depends on six light-invariant inputs; memoisable.
- ~~Reduced-motion flip while the pause toggle holds focus drops focus to `body`.~~ Moot as of 2026-08-15: the `Pause the sky` toggle was removed, and nothing on the page is hidden on a preference flip any more.
- Background-tab loads silently skip the authored entrance (self-heals; weather applies correctly).

## Opened by the pause-toggle removal (2026-08-15)

- **WCAG 2.2.2 Pause, Stop, Hide is no longer met (Level A).** Removing the toggle left the cloud drift, the star twinkle and the shooting stars with no in-page stop; `prefers-reduced-motion` is a user-agent preference, not the mechanism the criterion asks for. Tracked as the one unchecked R8 row in `docs/a11y-checklist.md`. Restoring it means restoring three layers together — the scrubber button, `scene.setAmbientPaused`, and the `--paused` CSS classes — all recoverable from git history.
