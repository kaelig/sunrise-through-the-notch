---
title: Animated Weather Sky and Star Motion - Plan
type: feat
date: 2026-08-14
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-plan-bootstrap
execution: code
---

# Animated Weather Sky and Star Motion - Plan

## Goal Capsule

- **Objective:** the First Light scene renders the selected morning's real cloud forecast as animated cloud layers in the sky, and the dark sky carries decorative star twinkle and occasional shooting stars — without violating the honesty principles, the WCAG 2.2 AA gates, or the painted-sky architecture.
- **Authority:** Requirements own product behavior; KTDs own mechanism within their cited requirements; `DESIGN.md` named rules and `PRODUCT.md` principles bind both. When they conflict, surface it — do not silently pick.
- **Execution profile:** unit-by-unit in dependency order (U1 → U2 → U3 → U4 → U5 → U6). U3, U4, and U5 must reach production in the same release: U3 and U4 introduce auto-starting ambient motion whose WCAG 2.2.2 pause mechanism arrives only in U5. Pure-library units land test-first; scene units verify through unit tests plus a served-page smoke.
- **Stop conditions:** stop and surface if a data source starts requiring a key or payment; if the a11y gate cannot pass with the pause-control approach; or if the payload extension breaks the verdict function's CDN cache behavior.
- **Tail ownership:** the calling pipeline owns simplification, review, commit, and PR.

---

## Product Contract

### Summary

Weather already reaches this page as text — the verdict fetches an Open-Meteo sightline cloud forecast and prints a clearness percent and tier. This work makes the sky itself show it: animated cloud layers whose density and character track the selected morning's forecast, a sun that dims and disappears as cloud cover rises, plus decorative star twinkle and shooting stars in the dark part of the sky. Two data facts shape the scope: the current payload carries live outlooks for at most five window mornings, and the scene's rest position has star opacity 0.000. The plan therefore extends the payload with per-day outlooks across the 10-day forecast horizon, and extends the light rail into real darkness so stars are actually reachable.

### Problem Frame

The product's core promise is "will the weather let you see it," but the page's signature surface — the full-viewport painted sky — says nothing about weather. Neighbors read a percent in small text under a sky that always looks clear. The forecast can only ever cover 10 days out, and the page deliberately lands on the window's peak morning, which usually sits beyond that horizon — so the win this plan targets is weather on every *forecastable* morning: scrubbing to a near-term date (the Today jump included) and visiting during an alignment window show the real sky; a typical off-window arrival keeps the painted sky, honestly. The scene already repaints itself per frame from sun altitude, so a forecast-driven cloud layer fits the existing architecture rather than fighting it. The stars exist (260 SVG circles) but are static and sit at zero opacity at the scene's rest position, so decorative star motion needs a reachable dark sky to be worth building.

### Requirements

**Weather visualization**

- R1. When the selected morning has a live sightline outlook, the sky region renders animated cloud layers whose density and character track that morning's low/mid/high cloud cover at its ridge-crossing instant.
- R2. Cloud cover attenuates the rendered sun: as cover rises, the sun disc, blooms, rim light, and the ridge haze band progressively dim, the star field dims with them, and a heavily overcast morning shows no crisp sun.
- R3. A morning with no live outlook renders no weather visuals — the painted sky stands unchanged, and only the existing text states what is or is not known. The scene never invents weather from climatology, defaults, or absence of data.
- R4. Weather is visible for near-term dates, not only window mornings: the verdict payload carries a per-day outlook for each remaining morning of the forecast horizon (today through day 9) with a published crossing, so scrubbing to any in-horizon morning (including via the Today button) shows its forecast.
- R5. Provider degradation keeps existing behavior: unavailable or malformed upstream means no clouds; partial coverage renders clouds with the existing "viewpoint only" text caveat as the sole marker.

**Stars and dark sky**

- R6. The star field carries a very slight pulsing twinkle — barely perceptible, never showy — and occasional shooting stars streak the dark sky. Both are decorative and astronomically non-literal, live inside the existing stars group, and fade out with dawn exactly as the star field does today.
- R7. Real darkness is reachable: for the selected morning, the light rail's lower bound extends to where star opacity saturates (sun altitude −11°) without leaving the sky palette's painted domain (−12° floor), and the boot entrance opens from that darkness with a dwell long enough for the stars to register before the light comes up.
- R8. All ambient motion (cloud drift, twinkle, shooting stars) is pausable via an in-page control (WCAG 2.2.2 Pause, Stop, Hide). Under `prefers-reduced-motion` everything renders static — with no strobe from the global animation clamp — and an OS-level toggle takes effect without a reload.
- R9. New visuals are decorative: `aria-hidden`, no pointer events, no new layout overflow at 360px. Every new color that carries graphics joins the contrast guard, so the inks stay readable over any cloud-and-sky composite the scene can paint.
- R12. Moving the light rail rotates the star field the way the real sky turns: stars arc around the north celestial pole's projected position (azimuth 0°, altitude ≈ the viewpoint's latitude — off-frame upper-left of this east-facing view) at the sidereal rate, so scrubbing toward dawn sweeps the field diagonally up-and-to-the-right. Somewhat accurate is the bar: correct pivot direction, sense, and rate; the field is decorative, not a star chart. Rotation is user-driven positional state (it follows the scrub, like the sun), so it runs under reduced motion and is not gated by the pause control; the boot entrance carries it as part of the authored moment.
- R10. The page stays idle-capable: no persistent `requestAnimationFrame` loop and no per-frame main-thread JS for ambient motion; cloud drift runs on compositor-friendly fixed layers; the star twinkle repaints the SVG scene layer, which is why the twinkling subset and its cycle rate stay small; shooting-star scheduling suspends while the tab is hidden.

**Honesty**

- R11. The colophon scale note discloses the new split: clouds are drawn from the live forecast when one exists; otherwise the sky is painted, as it says today.

### Acceptance Examples

- AE1. **Covers R1, R2.** Given the selected morning's outlook carries layers low 80% / mid 40% / high 10%, when the scene renders, then a dense low bank sits near the ridge with a moderate mid layer above it, and the sun is nearly hidden (the transmittance-style attenuation of KTD9 over those layers) — while the verdict text still carries the numeric outlook.
- AE2. **Covers R3, R4.** Given the scrubber lands on a date with no live outlook (beyond the horizon, in the past, or provider down), then no cloud visuals render and the existing outlook line alone states what is known.
- AE3. **Covers R8.** Given `prefers-reduced-motion: reduce`, then clouds render static, no twinkle or shooting star ever runs, and flipping the OS setting while the page is open changes this without a reload.
- AE4. **Covers R5 + stale-cache tolerance.** Given a payload without the new fields (a CDN-cached pre-deploy response, or an astronomy-only fallback), then the client treats it as "no cloud data" and the page renders exactly as it does before this feature.
- AE5. **Covers R3.** Given a typical off-window arrival — the default landing date is the window peak, usually beyond the forecast horizon — then the landing sky renders no cloud visuals and is the unchanged painted sky. Weather appears when the visitor scrubs to a near-term morning or arrives during a window.

### Scope Boundaries

**Deferred to Follow-Up Work**

- Hourly cloud density along the light rail — the payload carries one sample per morning (its crossing instant); density stays fixed while the rail scrubs, only lighting tracks.
- Precipitation, fog, or wind visuals — only cloud-cover fields are fetched today.
- A visual language for `coverage: "partial"` — the existing text caveat remains the only marker.
- Persisting the pause control's state across page loads (WCAG 2.2.2 does not require it).
- Full correction pass on `docs/a11y-checklist.md`, which still documents the pre-First-Light design; this plan only adds rows for the new motion controls where a unit touches the gate.

**Outside this product's identity**

- Per-visitor locations or weather; any general-purpose weather widget or chart-in-a-card treatment (the anti-reference in `DESIGN.md`).
- Weather on the social card — `scripts/build-og.ts` stays weather-independent.
- Changing the default landing date, the verdict copy or recommendation logic, or the calendar feed.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Weather reaches the client only through the existing `/api/verdict` payload.** `MorningOutlook` gains an optional `layers` field (the deciding point's interpolated `CloudSample`), and `VerdictPayload` gains an optional `horizonDays` array — per-day `VerdictMorning` entries for the horizon's remaining mornings, built unconditionally by `buildVerdict`. A date-anchored (`?date=`) build's entries simply carry `outlook: null` because its forecast is empty, and the CDN already varies on the date param, so cache keys are unaffected. Rejected: direct client-side Open-Meteo fetches — they bypass the CDN cache that bounds upstream calls by time and would put an unbounded third-party dependency in every visitor's browser. Also rejected: gating `horizonDays` on "today-anchored builds" — `buildVerdict` receives only `now` and cannot distinguish the two request kinds, and the gate buys nothing.
- KTD2. **The worst sightline point supplies both the number and the picture.** The point whose obscuration decides the clearness number and tier also supplies the raw layer breakdown the visuals render, so sky and verdict read from the same sample. Rejected: rendering the ridge point's layers (closer to what the viewer literally sees, but it lets sky and verdict diverge, which then needs explanatory copy).
- KTD3. **Clouds composite between the sky gradient and the blooms** as new fixed, `aria-hidden` layers in `scene.layers`. The screen-blended blooms then light the clouds from above (dawn glow falls on them), and the terrain path in the SVG occludes them below the ridge for free. Because the sun disc lives in the SVG above the clouds, R2's attenuation — dimming disc, blooms, rim, and haze by cloud cover — is what makes overcast read correctly. Rejected: a cloud group inside the SVG — it sits above the screen-blended blooms, so dawn light could never fall on the clouds.
- KTD4. **Cloud tints derive from the live sky palette, cool only, and the cloud mark is soft.** Tints are mixed per frame from the current `--s0…--s4` stops (Painted Sky Rule; Sun Owns the Warmth). The cloud mark is soft-edged radial-gradient bands built from those tints — no hard outlines, no white fills; U2's generator emits the per-puff centres and radii the gradients consume. Density is fixed per morning from the forecast; lighting tracks sun altitude as the light rail moves. Alpha caps are exported by the pure module and contract-tested: the guard asserts ink contrast against the worst-case stop-plus-cloud composite, not just the bare stops.
- KTD5. **Ambient motion is static-stylesheet CSS keyframes driven by scene-written custom properties; no persistent rAF loop.** The reduced-motion path is an explicit `animation: none` (the existing global `0.01ms` clamp turns an `infinite` animation into a strobe — the opposite of the rule's intent) plus a JS gate on the scene's live reduced-motion state. Shooting stars are episodic: a timeout scheduler spawns one-shot streak animations, gated on reduced motion, the pause state, and `document.hidden`. Cloud opacity changes cross-fade over a floor duration (≥300ms) so dragging the five-year scrubber never strobes clouds on and off. The CSP (`style-src 'self'`) allows CSSOM property writes and the static stylesheet, not injected style elements.
- KTD6. **A visible pause control is the WCAG 2.2.2 mechanism.** Cloud drift and twinkle auto-start and last beyond five seconds, and `prefers-reduced-motion` is a mitigation, not the pause mechanism the SC names — so the page gains one native 44px toggle that stops all ambient motion. Rejected: keeping every motion under five seconds (contradicts the requested ambient sky), or relying on reduced-motion alone (fails the SC for users who haven't set it).
- KTD7. **Absent data is "no weather," never "clear weather."** A payload missing `layers` or `horizonDays` — the post-deploy CDN window serves stale shapes for up to ~45 minutes, and astronomy-only fallbacks never carry them — takes the identical render path as `outlook: null`: no clouds. Client payload validation stays loose; the new fields are optional at the type level to encode this.
- KTD8. **The light rail's floor is derived per selected morning, not a fixed constant.** The floor is the minute offset where the sun model reaches −11° altitude — where the star fade `1 − smoothstep(−11°, −3.5°, alt)` saturates — clamped so the rendered sun never goes below the palette's −12° domain floor, where `skyStopsAt`, `bloomAt`, and `terrainColorAt` all clamp to a frozen frame. A fixed minute offset cannot work: ~−90 min overshoots the palette floor on equinox mornings (a dead stretch at the bottom of the rail) while still missing full star saturation in deep winter. To keep the derivation honest over the extended range, the sun model's `at(t)` samples real `sunPosition` at the crossing instant plus `t` (anchored to the almanac's published crossing) instead of extrapolating a 10-minute slope, which drifts up to ~2° at the extended floor. `boot()` opens at the floor with a dark dwell (~900ms) before the eased rise, re-tuned so the sweep rate stays close to today's entrance. Rejected: retuning the fade curve itself (falsifies the twilight astronomy); any fixed minute floor (cannot satisfy every season).
- KTD9. **Sun attenuation derives from the raw `CloudSample`, not the capped `obscurationPercent`.** The cap `min(100, low + mid + 0.5·high)` collapses every sky past 100 summed percent into one value, which would extinguish the sun under a half-covered sky while the cloud bands beside it draw half-open. A transmittance-style product over the raw layers keeps partly-cloudy and solid-overcast visually distinguishable and keeps the sun's state consistent with the drawn cloud density.

- KTD10. **Star motion is tuned quiet and turns with the clock** (session-settled: user-directed — chosen over the initial pronounced twinkle (opacity breathing to 0.42 of seeded) and a static-under-scrub field: "super subtle, we don't want a vegas strip light show", and stars should "rotate in a somewhat accurate way when the user moves the light cursor"). The twinkle's dip is shallow (≈0.8 of seeded opacity or gentler, slow cycles). Rotation applies as one group transform on the stars group, computed in `draw()`: angle = −(sidereal rate 0.2507°/min) × light-rail minutes from the crossing, about the projected celestial pole; the star field is generated over an extended domain (or wraps) so rotation never bares a corner, and the pivot projection is clamped/softened at telephoto spans where extrapolation explodes. No new animation loop — rotation is per-frame positional state like the sun.

### High-Level Technical Design

Data flow, server to compositor:

```mermaid
flowchart TB
  OM[Open-Meteo hourly cloud layers, 3 sightline points] --> WX[weather.ts: sightlineOutlook + layers]
  WX --> VD[verdict.ts: buildVerdict — mornings + horizonDays]
  VD --> FN[/api/verdict — CDN cached 900s ok / 300s degraded/]
  FN --> VP[verdict-panel: payload, getMorning]
  VP --> MAIN[main.ts: applyDate + panel.ready re-apply]
  MAIN --> SC[scene.setWeather — outlook or null]
  CSKY[cloud-sky.ts: pure layers-to-render mapping] --> SC
  SC --> PROPS[custom properties: band opacity, tint, drift, attenuation]
  PROPS --> ANIM[static-stylesheet keyframes — compositor drift]
```

Layer stack (z-order, bottom to top):

| z | Layer | Status |
|---|---|---|
| 0 | `.sky` gradient | existing |
| new | cloud band layer(s) — fixed, `aria-hidden` | **new** |
| 1 | `.bloom` (screen blend — dawn light falls on the clouds below it) | existing |
| 2 | `.bloom--core` (opacity now attenuated by cloud cover) | modified |
| 3 | `svg.scene` — terrain occludes clouds below the ridge; sun disc, rim, and haze attenuated; twinkle and shooting stars inside `g.stars` | modified |
| 4 | `.page` — gains the pause control in the scrubber's jump row | modified |

Weather render states: exactly two. **Live outlook with layers** → clouds plus attenuation. **Everything else** — outlook without layers, `outlook: null`, date absent from payload, astronomy-only fallback, fetch failure — is one shared "no data" path: the painted sky as it renders today.

### Assumptions

- Extending the payload with `horizonDays` is in scope: without it, live outlooks exist only for up to five window mornings and the feature is invisible outside windows. Upstream stays bounded by the existing 900s/300s CDN cache; the off-season skip in `needsForecast` is deliberately given up. This makes weather visible on scrubbed near-term mornings and during windows; the default landing view (the window peak) still usually renders the painted sky, which AE5 pins as correct.
- The light rail's range grows and its floor becomes per-date (`src/light-rail.ts` derives the slider's `min` and fill fraction from the floor, so it must receive the per-date value); the entrance is re-timed with a dark dwell; the rail's `step` is revisited so keyboard traversal stays reasonable. The star fade curve and the sky palette are untouched.
- The worst sightline point's layers drive the visuals so the picture always agrees with the verdict number.
- A no-data sky and a clear-forecast sky look identical; the outlook text plus the amended scale note carry the distinction. No separate "unknown" visual state is introduced.
- The pause control joins the page's existing button set (`− day`, `+ day`, `Today`, `Best morning`) in the scrubber's jump row and reuses their single shared button style; the a11y suite's exact Tab-order assertion is updated to include it.

---

## Implementation Units

### U1. Carry cloud layers and horizon days in the verdict payload

- **Goal:** the client receives per-layer cloud data for every forecastable morning, not just window mornings.
- **Requirements:** R1, R4, R5 (KTD1, KTD2, KTD7)
- **Dependencies:** none
- **Files:** `src/lib/weather.ts`, `src/lib/weather.test.ts`, `src/lib/verdict.ts`, `src/lib/verdict.test.ts`; `tests/a11y/axe.spec.ts` fixture only if the compiler requires it (new fields are optional, so it should not)
- **Approach:**
  1. `MorningOutlook` gains optional `layers: CloudSample` — the interpolated sample of the point whose obscuration decided the outlook, set inside `sightlineOutlook`.
  2. `VerdictPayload` gains optional `horizonDays: VerdictMorning[]` — one entry per horizon day (today through day `FORECAST_HORIZON_DAYS − 1`) with almanac coverage whose crossing has not already passed at `now`, built with the existing `toVerdictMorning`, unconditionally (KTD1).
  3. `needsForecast` also returns true when any horizon day's crossing sits inside the horizon — effectively every today request; the function shell's existing `date === today` gate still prevents upstream calls for archival dates, and the CDN cache keeps upstream bounded.
- **Execution note:** pure-function change; extend the existing table-driven tests first, then implement.
- **Test scenarios:**
  - `sightlineOutlook` attaches layers matching the sample of the worst point (the one that set `worstPointId`).
  - Partial coverage: layers come from the viewpoint, the only judged point.
  - Unavailable forecast: outlooks stay null; horizon-day entries carry `outlook: null`.
  - A date-anchored build (empty forecast) carries `horizonDays` whose entries all have `outlook: null`. Covers AE2.
  - A morning whose crossing already passed at `now` is omitted from `horizonDays`.
  - A date that is both a window morning and a horizon day carries consistent outlook data in both arrays.
- **Verification:** `npm test` green; `netlify dev` smoke of `GET /api/verdict` shows `layers` and `horizonDays` (run from the main checkout — the functions server misbehaves in agent worktrees).

### U2. Pure cloud visual model

- **Goal:** a deterministic, unit-tested mapping from forecast layers and sun altitude to everything the scene needs to draw clouds.
- **Requirements:** R1, R2, R9 (KTD4, KTD9)
- **Dependencies:** U1 (types only)
- **Files:** `src/lib/cloud-sky.ts` (new), `src/lib/cloud-sky.test.ts` (new), `tests/contrast-tokens.test.ts`
- **Approach:**
  1. Map `CloudSample` → per-band render parameters: coverage fraction and opacity for a high cirrus veil, a mid puff layer, and a low bank near the ridge — each monotonic in its layer percent.
  2. Tints mixed from the current sky stops via the existing `mixHex` (cool only); exported alpha caps bound the worst-case composite.
  3. Attenuation factors from the **raw layer sample** via a transmittance-style product (KTD9): one factor for sun disc / blooms / rim / haze, one dimming `--star-op` — both monotonic in each layer.
  4. A deterministic seeded puff-shape generator, following the `starField()` pattern in `src/scene.ts`, emitting per-puff centres and radii for the soft-edged radial gradients (KTD4).
- **Execution note:** test-first; this module is the contract the scene and the contrast guard both consume.
- **Test scenarios:**
  - Monotonicity per band; 0% everywhere → all-zero output; 100% low → near-cap low-band opacity. Covers AE1.
  - Attenuation ≈ full sun at 0% cover; ≈ hidden sun under solid low overcast; a 50/50 low+mid sky attenuates measurably less than a 100/100 sky (no cap collapse — KTD9).
  - Shape generator is deterministic for a fixed seed.
  - Contrast guard: for every sky keyframe stop and every cover level at max alpha, `--ink` holds ≥ 4.5:1 and the display-headline requirement ≥ 3:1 over the stop-plus-cloud composite — extend `tests/contrast-tokens.test.ts` to import this module the way it already imports the palette tables.
- **Verification:** `npm test`.

### U3. Cloud layers in the scene

- **Goal:** the scene renders, animates, and clears forecast clouds, and the sun answers to cloud cover.
- **Requirements:** R1, R2, R3, R5, R8, R9, R10, R11 (KTD3, KTD4, KTD5, KTD7, KTD9)
- **Dependencies:** U2
- **Files:** `src/scene.ts`, `src/scene.test.ts` (new), `src/styles.css`
- **Approach:**
  1. New fixed cloud layer element(s), `aria-hidden`, no pointer events, inserted in `scene.layers` between the sky and the wide bloom.
  2. New `setWeather(outlook: MorningOutlook | null)` API; an outlook without `layers` is identical to null (KTD7).
  3. `draw()` writes cloud custom properties (band opacities, tints, drift parameters) the way it writes `--star-op`; drift keyframes live in `src/styles.css` with an explicit `animation: none` under `prefers-reduced-motion`.
  4. Cloud opacity changes cross-fade with a ≥ 300ms floor so date scrubbing never strobes.
  5. Sun disc, bloom-core opacity, rim, the haze band, and `--star-op` multiply by U2's attenuation factors.
  6. Weather passed during `boot()` is held and applied when the entrance completes, so clouds never fade in over the authored moment.
  7. The scale-note sentence gains the R11 honesty clause.
- **Test scenarios** (happy-dom, using the scene's injectable `matchMedia`/`viewport`):
  - `setWeather(null)` and outlook-without-layers → cloud opacities 0; painted sky unchanged. Covers AE2, AE4.
  - Overcast outlook → sun-disc/bloom/haze attenuation applied; star opacity dimmed. Covers AE1.
  - `reducedMotion` → drift properties render static. Covers AE3.
  - Weather set mid-boot applies only at rest.
  - Moving the light (sun altitude) re-derives cloud tints while density stays fixed.
- **Verification:** `npm test`; visual smoke on `npm run dev` by calling `scene.setWeather(...)` directly with a sample outlook — the payload wiring lands in U6, and plain `vp dev` serves no `/api/verdict`.

### U4. Reachable darkness and star motion

- **Goal:** the entrance opens under real stars; stars twinkle and occasionally shoot, then dawn erases them.
- **Requirements:** R6, R7, R8, R10 (KTD5, KTD8)
- **Dependencies:** U3 (sequenced — same files)
- **Files:** `src/scene.ts`, `src/scene.test.ts`, `src/light-rail.ts`, `src/light-rail.test.ts` (new), `src/styles.css`, `DESIGN.md`
- **Approach:**
  1. Per-date floor (KTD8): the scene derives the selected morning's floor (sun altitude −11°, clamped at the palette's −12°) from a sun model whose `at(t)` samples real `sunPosition` anchored at the published crossing; the floor replaces the fixed `LIGHT_T_MIN` and flows to the light rail through its existing `setContext` (the rail derives `slider.min` and its fill fraction from it); the hard-coded `−44` track floor in `draw()` derives from the floor constant instead of a literal.
  2. Boot: a dark dwell (~900ms) at the floor, then the eased rise re-tuned (duration and easing) so the sweep rate stays close to today's entrance; revisit the rail `step` so keyboard traversal of the larger range stays reasonable.
  3. Twinkle: move each star's seeded opacity off the SVG `opacity` presentation attribute onto a per-star custom property (presentation attributes lose the cascade to any author CSS, so a keyframe animating `opacity` would erase the seeded per-star depth); the stylesheet keyframe animates a separate twinkle factor that `.star { opacity: calc(...) }` multiplies in; animate a deterministic subset (roughly a quarter of the 260) with per-star delays from the seed; explicit `animation: none` under `prefers-reduced-motion`.
  4. Shooting stars: a timeout scheduler (~8–20s jitter) spawns a one-shot streak inside `g.stars` (so it inherits the dawn fade), reusing the existing star fill — no new color token; the node is removed when its animation ends, and removed immediately when the pause toggle engages or the tab hides (a paused animation never fires `animationend`), with a duration-sized timeout fallback; never schedules under reduced motion, while paused, or while `document.hidden`.
  5. Update `DESIGN.md`: the motion section, the rail-bounds text, and the "gate any new motion" Do-rule, which must now require `animation: none` for looping animations rather than pointing at the clamp.
- **Test scenarios:**
  - For every window morning, the derived floor yields star opacity ≥ 0.95 with a no-outlook fixture, and the floor never takes the sun below −12°.
  - The scheduler never fires under `reducedMotion`; suspends on hidden; resumes on visible.
  - An in-flight streak is removed on pause and on tab-hide; a streak's fill matches the star field's.
  - Twinkling stars keep their seeded relative opacities (the custom-property path, not the presentation attribute).
  - The light rail's `min`, fill fraction, and readout track the per-date floor (`src/light-rail.test.ts`, the module's first test).
  - During the boot dwell, star opacity stays ≥ 0.8.
- **Verification:** `npm test`; `npm run test:a11y` (this unit adds no focusable element); a served-page smoke of the entrance.

### U5. Pause control for ambient motion

- **Goal:** one visible control stops all ambient sky motion, satisfying WCAG 2.2.2.
- **Requirements:** R8 (KTD6)
- **Dependencies:** U3, U4
- **Files:** `src/scrubber.ts`, `src/main.ts`, `src/scene.ts`, `src/scene.test.ts`, `src/styles.css`, `DESIGN.md`, `docs/a11y-checklist.md`, `tests/a11y/axe.spec.ts`
- **Approach:**
  1. A native `button` toggle as the last child of the existing `.scrub-jump` row in `src/scrubber.ts` (after `Today` and `Best morning`), 44px, the page's one shared button style, amber focus ring. The accessible name stays "Pause the sky"; `aria-pressed` carries the state; the pressed state renders as the 9% amber wash `DESIGN.md` already uses for the current morning cell.
  2. Toggling sets the scene's ambient state: `animation-play-state: paused` on the animated layers, suspension of the shooting-star scheduler, and immediate removal of any in-flight streak (per U4).
  3. Reduced-motion goes live: widen the scene's injectable `matchMedia` to a MediaQueryList-like with change events and convert the construction-time `reducedMotion` constant to live state; under reduced motion the control is hidden (the listener sets and clears `hidden` — there is nothing to pause) and ambient motion stays off regardless of the toggle.
  4. Update the exact Tab-order assertion in `tests/a11y/axe.spec.ts` (it covers the motion-allowed case), append the new-motion rows to `docs/a11y-checklist.md`, and extend `DESIGN.md`'s Buttons variants sentence and frontmatter components block with the toggle.
- **Test scenarios:**
  - Toggle pauses and resumes drift, twinkle, and the scheduler; `aria-pressed` tracks state.
  - Reduced motion hides the control and keeps ambient motion off regardless of prior toggle state; flipping the OS setting mid-session takes effect without reload. Covers AE3.
  - a11y suite passes with the updated Tab order, 44px hit target, both color schemes, and zero horizontal overflow at 360px.
- **Verification:** `npm test`; `npm run test:a11y`; a served-page smoke confirming the toggle stops cloud drift, twinkle, and shooting stars.

### U6. Wire the verdict outlook into the scene

- **Goal:** the scrubbed date's outlook reaches the scene on every date change and when the payload lands.
- **Requirements:** R1, R3, R4, R5 (KTD7)
- **Dependencies:** U1, U3
- **Files:** `src/verdict-panel.ts`, `src/verdict-panel.test.ts`, `src/main.ts`, `src/main.test.ts` (new)
- **Approach:**
  1. Panel accessor `getMorning(date): VerdictMorning | null`, looking up `mornings` first, then `horizonDays`.
  2. `applyDate` in `src/main.ts` passes `panel.getMorning(date)?.outlook ?? null` to `scene.setWeather`.
  3. `panel.ready.then(...)` re-applies the current date — the fetch resolves after the initial `applyDate`, so without this, clouds never appear on first load.
  4. The astronomy-only state returns null for every date.
- **Test scenarios:**
  - Accessor finds a window morning; finds a horizon day; returns null for an out-of-horizon date, the astronomy-only state, and a payload missing `horizonDays`. Covers AE2, AE4.
  - After `ready` resolves, the scene receives the current date's outlook exactly once more (`src/main.test.ts` — the entry module's first test; `mountApp` is exported, mount it against an injected fetch).
- **Verification:** `npm test`; browser smoke on `netlify dev` from the main checkout (plain `vp dev` serves no `/api/verdict`): Today shows forecast clouds, a far-future date shows none.

### U7. Sidereal star rotation and quiet twinkle

- **Goal:** scrubbing the light turns the star field like the real sky, and the twinkle becomes barely perceptible.
- **Requirements:** R6, R12 (KTD10)
- **Dependencies:** U4, U5 (same files — sequenced after)
- **Files:** `src/scene.ts`, `src/scene.test.ts`, `src/styles.css`, `DESIGN.md`
- **Approach:**
  1. In `draw()`, project the celestial pole (azimuth 0°, altitude = observer latitude) through the frame's `X`/`Y` mapping and set one rotation transform on the stars group: angle −0.2507°/min × (lightT − 0), counterclockwise on screen as time advances (stars near the eastern horizon rise up-and-right). Clamp or soften the pivot when a telephoto span throws the projection to extreme distances, keeping arc sense and magnitude plausible.
  2. Keep the field filled under rotation: extend the seeded generation domain beyond the viewport (or wrap positions) so no corner bares as the field turns; seeded values for the existing 260 stars stay byte-identical where feasible.
  3. Soften the twinkle keyframes: dip ≈0.8 of seeded opacity or gentler, cycles slow; shooting stars and dawn fade unchanged.
  4. Note the rotation in `DESIGN.md`'s scene/motion text (user-driven positional motion, not ambient animation — runs under reduced motion and ignores the pause control).
- **Test scenarios:**
  - Moving the light (setLightT) changes the stars group's rotation transform; the angle matches the sidereal rate for the scrubbed minutes and its sense is counterclockwise (negative SVG angle as t increases).
  - At the same light position the rotation is stable across draws (no drift without input).
  - Reduced motion: rotation still follows the scrub; twinkle stays off.
  - Twinkle keyframes never dip below ≈0.8 of seeded opacity.
- **Verification:** `npm test` green; served-page smoke — scrub the light rail and watch the field arc about an upper-left pivot; twinkle reads as a faint shimmer, not a light show.

---

## Verification Contract

| Gate | Command | Proves |
|---|---|---|
| Unit suites | `npm test` | New weather/verdict fields, cloud model, scene weather states, star and rail behavior, panel accessor, entry wiring |
| Types | `npm run typecheck` | Payload extensions stay sound across client, function, and fixtures |
| Lint | `npm run lint` | House style |
| Contrast guard | `npm test` (includes `tests/contrast-tokens.test.ts`) | Inks readable over every stop-plus-cloud composite |
| A11y gate | `npm run test:a11y` | Axe WCAG 2.2 AA both schemes, updated Tab order, 44px targets, no 360px overflow |
| Build | `npm run build` | Almanac + social card + bundle still assemble |
| Function smoke | `netlify dev`, then `GET /api/verdict` | `layers` + `horizonDays` present; run from the main checkout, never an agent worktree |

The WCAG 2.2.2 obligation itself is not machine-checkable by axe — the pause control's behavior is proven by U5's unit scenarios plus the browser smoke.

## Definition of Done

- All six units landed; every gate above green. U3, U4, and U5 deploy in the same release (Goal Capsule execution profile).
- Behavior verified in a served browser: a live-outlook morning renders clouds matching its forecast with the sun attenuated (AE1); no-data dates render the unchanged painted sky (AE2, AE5); the entrance opens on a dark dwell under twinkling stars and shooting stars appear over time; scrubbing the light rotates the star field about the pole direction at the sidereal rate (R12); the twinkle reads as barely perceptible (R6); the pause control stops all ambient motion; reduced-motion renders fully static with no strobe (AE3); a payload without the new fields degrades silently (AE4).
- The scale note and `DESIGN.md` (motion section, rail bounds, motion-gating rule, buttons set) updated; `docs/a11y-checklist.md` gained the new-motion rows; the social card remains weather-free.
- No abandoned experimental code or dead flags left in the diff.

---

## Sources & Research

- Coverage simulation run against the real `data/almanac.json`: the current payload carries at least one live outlook on 59/365 days (16.2%); the default landing date has one on 10/365 (2.7%), rising only to ~6% with `horizonDays`. Drove KTD1, R4, and AE5's honest framing of the landing view.
- Star opacity measured at the scene's rest position: 0.000; at the current rail floor: ≤ 0.301 (`src/scene.ts`, `--star-op` = `1 − smoothstep(−11, −3.5, altitude)`). The saturation altitude (−11°) and the palette's domain floor (−12°, where `skyStopsAt`/`bloomAt`/`terrainColorAt` clamp) bracket the floor tightly, and the minutes-to-altitude mapping swings by season — no fixed minute offset satisfies every date. Drove KTD8 and R7.
- `obscurationPercent` is `min(100, low + mid + 0.5·high)` — every sky past 100 summed percent collapses to the cap. Drove KTD9.
- Each star's seeded opacity is an SVG presentation attribute, which loses the cascade to any author CSS — a keyframe animating `opacity` would flatten the field. Drove U4's custom-property twinkle path.
- `boot()` runs a fixed 2700ms with a front-loaded ease (`1 − 2^(−9p)`) that covers ~45% of the rail in the first 250ms — an extended floor without a dwell would burn the starry segment almost instantly. Drove KTD8's dwell.
- The global reduced-motion clamp (`src/styles.css`) sets `animation-duration: 0.01ms` without touching iteration count — an `infinite` keyframe animation strobes instead of stopping. Drove KTD5.
- CSP in `netlify.toml` is `style-src 'self'` (no `'unsafe-inline'`): CSSOM property writes and the static stylesheet are allowed; injected style elements are not. Dev serves no CSP, so this only fails in production if ignored.
- Stacking and blend order (`src/styles.css`): `.bloom` uses `mix-blend-mode: screen` at z1–2 above the sky and below the SVG. Drove KTD3.
- Existing conventions: pure logic in `src/lib/` with colocated tests; DOM modules in `src/`; happy-dom via `// @vitest-environment happy-dom`; every module cites its requirement IDs in a header comment; text lands via `textContent` only.
