# Accessibility checklist — manual checks axe cannot make

Automated coverage: `npm run test:a11y` scans both homepage states (in-window
via a routed `/api/verdict` fixture, astronomy-only via an aborted route) with
axe against `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa` in the light AND
dark schemes, scans the paused-sky state in both schemes as well, and drives
the scrubber keyboard-only. `npm test` guards the token palette
(`tests/contrast-tokens.test.ts`).

Axe skips contrast inside SVG entirely ([axe-core issue
#1819](https://github.com/dequelabs/axe-core/issues/1819)), so the silhouette
scene is covered by computed ratios below plus the token-level unit test —
never by axe.

Ratio math: WCAG contrast = (L1 + 0.05) / (L2 + 0.05), where L is relative
luminance — each sRGB channel c/255, then c/12.92 if c ≤ 0.04045 else
((c + 0.055)/1.055)^2.4, combined as 0.2126 R + 0.7152 G + 0.0722 B. Targets:
4.5:1 for text (1.4.3), 3:1 for non-text graphics (1.4.11).

## Silhouette / SVG contrast (computed from the tokens in src/styles.css)

- [x] Sun track vs sky, light: `#c9530a` on `#e3edf2` = **3.74:1** (≥ 3:1).
      Example math: L(#c9530a) = 0.2126·0.578 + 0.7152·0.087 + 0.0722·0.0027
      ≈ 0.185; L(#e3edf2) ≈ 0.828; (0.828+0.05)/(0.185+0.05) = 3.74.
- [x] Sun track vs sky, dark: `#ffb347` on `#0c1620` = **10.24:1**.
- [x] Terrain vs sky, light: `#2f4d3d` on `#e3edf2` = **7.85:1**.
- [x] Terrain vs sky, dark: `#4a7357` on `#0c1620` = **3.37:1** (the U5
      functional palette failed this at 1.32:1 — `#1f2f28` on `#101b26`; the
      token pass lightened the dark-scheme ridge to a moonlit forest green).
- [x] Notch highlight vs sky: light `#a36400` = **4.03:1**, dark `#ffc400` =
      **11.42:1**.
- [x] Below-ridge dashed track vs sky: light `#77716a` = **4.06:1**, dark
      `#8a948f` = **5.83:1**.
- [x] Crossing-marker dot vs sky: light `#b56a00` = **3.51:1**, dark `#ffd54f`
      = **12.93:1** (each dot also carries a contrasting ring stroke).
- [x] All of the above re-verified continuously: `tests/contrast-tokens.test.ts`
      parses the `light-dark()` token declarations and asserts every pair,
      both schemes, on every `npm test` run (27 tests, all passing
      2026-08-14).

## Text and control contrast (token-level, both schemes)

- [x] Body ink on page background: light **13.54:1**, dark **14.53:1**.
- [x] Ink on button surface: light **12.28:1**, dark **12.12:1**; on the date
      field: light **14.43:1**, dark **13.35:1**.
- [x] Muted ink (caveat, captions) on background: light **6.61:1**, dark
      **7.75:1**.
- [x] Amber accent ink (status line, visibility notes, feed link) on
      background: light `#8f4400` = **6.40:1**, dark `#ffb45e` = **10.01:1**.
      The dark-scheme baseline before the token pass failed axe here
      (`#ffb347` at 1.78:1 against the unstyled white body); fixed by giving
      `body` an explicit token background.
- [x] Placeholder mark: ink on `#ffdf8f` = **11.46:1** light, on `#6b5200` =
      **6.12:1** dark.
- [x] Control borders (1.4.11): `#75827c` = **3.31–3.66:1** light, `#66787f`
      = **3.19–3.82:1** dark, against surface and background.

## Keyboard-only scrub pass

- [x] Tab order reaches prev button → slider → next button → date picker;
      ArrowRight on the slider advances the date label one day; every control
      keeps a ≥ 44×44 px hit target at a 360 px viewport; no horizontal
      overflow at 360 px. Evidence: automated in
      `tests/a11y/axe.spec.ts` ("scrubber is keyboard-only operable in focus
      order at 360px"), passing 2026-08-14. Home/End jump to the almanac
      bounds and out-of-range picker dates clamp with an announcement
      (covered by `src/scrubber.test.ts`).

## Ambient sky motion (added with the animated weather sky; R8)

The sections above predate the drifting clouds, the star twinkle and the
shooting stars. These rows cover the motion those added and the control that
stops it.

- [x] **WCAG 2.2.2 Pause, Stop, Hide.** Every ambient motion on the page —
      the three cloud decks' drift, the star twinkle, the shooting stars —
      stops from one in-page control: the `Pause the sky` toggle, the last
      control in the jump row. It is a native `button` in the page's one
      shared button style, ≥ 44×44 px, with the amber focus ring. Evidence:
      `tests/a11y/axe.spec.ts` ("every ambient motion is pausable, and reduced
      motion goes live"), passing 2026-08-15.
- [x] Its accessible name is the constant "Pause the sky" in both states —
      the state rides on `aria-pressed`, so the control is never renamed
      underfoot (4.1.2). Pressed, it renders as a 9% amber wash, the same
      treatment the currently scrubbed morning cell carries. Contrast of body
      ink on that wash is scanned by axe in the paused state in BOTH schemes
      ("axe WCAG 2.2 AA, sky paused, light/dark scheme"), passing 2026-08-15.
- [x] The light itself — the entrance and the light rail — is deliberately
      NOT covered by the toggle, on two different grounds. The rail is
      visitor-driven: it moves only while a hand is on it. The entrance is
      not: it auto-starts on load and runs about 5.5 seconds on the window
      peaks the page opens on (a 900 ms dwell in the dark, then a ~4.6 s
      rise), reaching about 7.3 seconds on the deepest morning in the
      almanac's five years. It does not loop, and user input does not
      interrupt it — moving the light rail mid-entrance is overwritten by the
      next frame of the sweep, so it must rest on 2.2.2's exception for
      motion that is essential: this is the page's single authored loading
      moment, the one time the sky is shown coming up rather than scrubbed
      to. Under `prefers-reduced-motion` it is skipped outright (the light
      renders at rest), and the preference arriving mid-sweep ends it on the
      spot. The toggle stops everything that loops.
- [x] **Reduced motion needs no reload.** Flipping the OS-level
      `prefers-reduced-motion` switch under an open page stills the sky on the
      spot and removes the pause toggle (nothing left to pause); flipping it
      back restores the toggle with its previous pressed state, and the sky
      follows that state. Switching it on mid-entrance lands the light at rest
      instead of finishing the sweep. Evidence: emulated live in the Playwright
      test above, and in `src/scene.test.ts` ("live reduced motion") plus
      `src/scrubber.test.ts` ("ambient pause control"), passing 2026-08-15.
- [x] Nothing loops behind the visitor's back: the twinkle is CSS switched off
      with an explicit `animation: none` (never the global 0.01ms clamp, which
      would turn an infinite animation into a strobe), and the streaks are
      `setTimeout`-scheduled with no standing `requestAnimationFrame` — the
      scheduler also suspends while the tab is hidden.
- [x] **Tab order, current.** Supersedes the older keyboard-only row above:
      morning slider → light slider → `− day` → `+ day` → date picker (which
      owns its own month/day/year stops) → `Today` → `Best morning` →
      `Pause the sky`. Every one of those keeps a ≥ 44×44 px hit target at a
      360 px viewport with no horizontal overflow. Evidence: same spec file,
      "scrubber is keyboard-only operable in focus order at 360px", passing
      2026-08-15.

## VoiceOver spot-checks (owner: needs a human with macOS/iOS VoiceOver)

- [ ] With VoiceOver on, focus the "Sunrise date" slider and step with
      arrow keys: it must announce the full date from `aria-valuetext`
      (e.g. "August 15, 2026"), never a bare index like "1 of 1825".
- [ ] With VoiceOver on, focus the "Pause the sky" toggle and activate it
      twice: it must announce as a toggle button whose name stays "Pause the
      sky" while only its pressed/not-pressed state changes — never a button
      that renames itself to "Resume the sky".
- [ ] With VoiceOver on, run past an almanac bound (Home, then ArrowLeft) and
      jump to an out-of-range date in the picker: the polite live region must
      announce the clamp message ("Already at the first date in the
      almanac…") without stealing focus.
