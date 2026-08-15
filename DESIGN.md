---
name: Sunrise Through the Notch
description: The page is the sunrise — a full-bleed pre-dawn sky, the real Cascade ridge as a dark cutout, and the verdict set into the light.
colors:
  ink: "#f6ece0"
  ink-sky: "#d6dcec"
  ink-land: "#93a3a6"
  amber: "#ffb45e"
  amber-deep: "#4a2f12"
  sun-core: "#ffcf8a"
  land-bg: "#070c0d"
  sky-zenith: "#04060e"
  sky-ridge: "#1b2138"
  rule: "color-mix(in oklab, #93a3a6 22%, transparent)"
typography:
  display:
    fontFamily: "\"Fraunces Variable\", Fraunces, Georgia, serif"
    fontSize: "clamp(2rem, 1.1rem + 3.1vw, 3.9rem)"
    fontWeight: 300
    lineHeight: 1.06
    letterSpacing: "-0.022em"
    fontVariation: "\"SOFT\" 40, \"opsz\" 120"
  headline:
    fontFamily: "\"Fraunces Variable\", Fraunces, Georgia, serif"
    fontSize: "1.06rem"
    fontWeight: 500
    lineHeight: 1.55
    letterSpacing: "0.005em"
    fontVariation: "\"SOFT\" 30, \"opsz\" 24"
  title:
    fontFamily: "\"Fraunces Variable\", Fraunces, Georgia, serif"
    fontSize: "2.15rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "normal"
    fontVariation: "\"SOFT\" 30, \"opsz\" 60"
  body:
    fontFamily: "\"Inter Variable\", Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "normal"
  caption:
    fontFamily: "\"Inter Variable\", Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.84rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "\"Inter Variable\", Inter, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.72rem"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "0.1em"
    textTransform: "uppercase"
rounded:
  none: "0"
  xs: "2px"
  sm: "3px"
  focus: "6px"
  pill: "50%"
spacing:
  hairline: "1px"
  gutter: "clamp(1.15rem, 3.6vw, 3rem)"
  rail-gap: "0.4rem"
  column-gap: "clamp(1.2rem, 3vw, 2.6rem)"
  control-height: "44px"
components:
  button-step:
    backgroundColor: "color-mix(in oklab, {colors.ink} 6%, transparent)"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 0.8rem"
    height: "44px"
  button-step-hover:
    backgroundColor: "color-mix(in oklab, {colors.ink} 12%, transparent)"
  button-toggle-pressed:
    backgroundColor: "color-mix(in oklab, {colors.amber} 9%, transparent)"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 0.8rem"
    height: "44px"
  button-toggle-pressed-hover:
    backgroundColor: "color-mix(in oklab, {colors.amber} 16%, transparent)"
  input-date:
    backgroundColor: "color-mix(in oklab, {colors.ink} 6%, transparent)"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 0.8rem"
    height: "44px"
  rail-thumb:
    backgroundColor: "{colors.amber}"
    rounded: "{rounded.pill}"
    size: "15px"
  rail-track:
    backgroundColor: "color-mix(in oklab, {colors.ink-land} 34%, transparent)"
    height: "1px"
    width: "100%"
  morning-cell:
    backgroundColor: "{colors.land-bg}"
    textColor: "{colors.ink-land}"
    rounded: "{rounded.none}"
    padding: "0.4rem 0.65rem 0.5rem"
    height: "74px"
  morning-cell-hover:
    backgroundColor: "color-mix(in oklab, {colors.ink} 7%, transparent)"
  morning-cell-current:
    backgroundColor: "color-mix(in oklab, {colors.amber} 9%, transparent)"
  morning-flag:
    textColor: "{colors.amber}"
    typography: "{typography.label}"
  meter:
    backgroundColor: "color-mix(in oklab, {colors.amber} 12%, transparent)"
    height: "2px"
    width: "10rem"
  placeholder-mark:
    backgroundColor: "color-mix(in oklab, {colors.amber} 20%, transparent)"
    textColor: "color-mix(in oklab, {colors.amber} 80%, {colors.ink})"
    rounded: "{rounded.xs}"
    padding: "0 0.28em"
  validation-banner:
    textColor: "color-mix(in oklab, {colors.amber} 74%, {colors.ink})"
    typography: "{typography.caption}"
    padding: "0.5rem 0 0"
  candidate-card:
    backgroundColor: "{colors.land-bg}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0.75rem 1rem"
---

# Design System: Sunrise Through the Notch

## Overview

**Creative North Star: "First Light"**

The page is not about the sunrise; the page *is* the sunrise. A full-bleed pre-dawn Cascade sky fills the viewport, the real eastern ridge is cut out of it as a dark silhouette from the site's own elevation data, and the verdict — one plain sentence, set large in Fraunces — sits in the sky above the ridge line. Everything below that ridge line is instrument: the alignment score, the two rails, the window's mornings, the colophon. The seam between them is the horizon itself, measured every frame so copy never crosses it.

The world is naturalistic rather than decorative. The sky's five gradient stops and the ground colour are not authored constants: `src/lib/sky-palette.ts` holds ten hand-mixed keyframes indexed by the sun's altitude above the true horizon, and the scene interpolates them and writes `--s0…--s4`, `--land-bg`, the two bloom colours and the star opacity onto the document element on every frame. Scrub the light rail and the whole page changes temperature with it. Warmth is the sun's alone — it arrives as blooms and rim light at the sun's azimuth, never as a band painted across the horizon and never as a warm page background. Against that moving ground, four inks stay fixed and are contract-tested for contrast against every state the palette can paint.

Depth is refused everywhere except one place. No cards, no panels, no raised surfaces, no borders heavier than a hairline; regions are divided by 1px rules in a desaturated slate, and the mornings grid gets its cell separators from a 1px grid gap over a rule-coloured background. The single `box-shadow` in the system is the amber glow under the two rail thumbs, because those are the only objects the visitor is meant to grab. The anti-reference is explicit and load-bearing: this refuses the category default of a chart-in-a-card weather page.

**Key Characteristics:**
- The page is a scene, not a document: fixed sky, bloom, and ridge layers behind flowing content.
- Sky and ground colours are painted per frame from an altitude-indexed palette; only the inks are fixed.
- Amber is the only accent and always means signal: the sun, the notch mark, the selection, the controls.
- Hairline rules and a 1px grid gap instead of cards; one shadow in the whole system.
- Fraunces Variable on full axes for the display voice, Inter Variable for everything that has to be read fast.
- Native controls, ≥44px, amber focus ring — the scrubber's accessibility is a product commitment, not a style choice.

## Colors

A cold pre-dawn palette that the scene keeps repainting, with one warm accent that only ever means "look here".

### Primary

- **Signal Amber** (`#ffb45e`): the only accent in the system. It marks the sun's own light (rail thumbs, the notch bearing mark, the meter's bright end), the current selection, links, the focus ring, and the BEST/BACKUP flags. Contract-tested at 4.5:1 against every terrain state the palette paints.
- **Ember Deep** (`#4a2f12`): the dark end of the alignment meter's single-hue ramp. A 0% morning reads as a nearly extinguished ember; a 98% morning reads as the sun core. It is a ramp anchor, never a surface or a text colour.
- **Sun Core** (`#ffcf8a`): the bright end of that same meter ramp, and the sun's own bloom colour in the scene. The two uses are deliberately the same value.

### Neutral

- **First Light Ink** (`#f6ece0`): a warm off-white that is meant to read as the light itself rather than as white. Body copy on the land, the display headline in the sky, the masthead title, numerals. The default `color` on `body`.
- **Sky Ink** (`#d6dcec`): a cool blue-grey for the one line of copy that sits highest in the sky — the place line under the masthead — where a warm ink would fight the zenith stops.
- **Land Ink** (`#93a3a6`): a desaturated slate for secondary copy on the ground: labels, outlook lines, the colophon, meter units. Also the source of `--rule` (the same slate at 22% over transparent), so every divider is the quiet ink at low volume.
- **Ridge Ground** (`#070c0d`): the terrain fill and the instrument's background — literally the same colour, so the drawn ridge and the block of content below it are one continuous mass. Scene-written each frame between a night value (`#04070a`) and a full-daylight value (`#0a1113`).

### Scene (written by the palette, not authored in CSS)

- **Zenith** (`#04060e`) through **Ridge Sky** (`#1b2138`): the stylesheet's five `--s0…--s4` declarations are the night state and a static fallback. The live values come from `SKY_KEYFRAMES` (ten altitude keyframes, −12° to +6°), mixed in linear light and written to `:root` on every frame.
- **Blooms**: a broad twilight wash (`--bloom-a`) and a tight sun bloom (`--bloom-b`) travel from cold plum through orange as the sun rises, composited with `mix-blend-mode: screen` so light adds rather than overlays. A third layer, the sun core (`--bloom-core`, `#ffcf8a`), fades in on its own opacity track.

### Named Rules

**The Painted Sky Rule.** The sky stops, the bloom colours, the star opacity and `--land-bg` belong to `src/lib/sky-palette.ts` and are rewritten by the scene every frame. Never hard-code a sky colour in CSS, and never assume a fixed background behind anything that sits above the ridge line.

**The Contract-Tested Ink Rule.** `--ink`, `--ink-sky`, `--ink-land` and `--amber` are parsed straight out of the stylesheet by `tests/contrast-tokens.test.ts` and checked against every sky stop and every terrain state the palette can produce. A new colour that carries text or graphics joins that guard, or it does not ship. Axe cannot judge the JS-painted scene (axe-core #1819); this test is the only thing that can.

**The Sun Owns the Warmth Rule.** Warmth belongs to the sun's azimuth — the two blooms, the rim light, the core. Never a warm band across the full horizon, never a warm surface, never a warm ink in the upper sky. Amber outside the scene is spent only on signal: the sun, the selection, the control the hand is on.

## Typography

**Display Font:** Fraunces Variable (with Fraunces, Georgia, serif)
**Body Font:** Inter Variable (with Inter, ui-sans-serif, system-ui, sans-serif)

Both are self-hosted through `@fontsource-variable`, because the Content-Security-Policy allows `font-src 'self'` only. Fraunces is used on its full axis set, not just weight: the display headline runs at `opsz 120`, `SOFT 40`, weight 300 — optically sized for a headline and softened at the terminals so it reads as morning light rather than as a masthead serif. Inter carries everything that has to be scanned in a hurry: times, percentages, outlook lines, controls.

**Character:** A soft high-contrast serif set very large and very light against the sky, over a plain neutral sans on the ground. The serif is the voice of the morning; the sans is the voice of the instrument.

### Hierarchy

- **Display** (weight 300, `clamp(2rem, 1.1rem + 3.1vw, 3.9rem)`, line-height 1.06, `SOFT 40 / opsz 120`, tracking −0.022em): the one sentence in the sky — "The sun comes up inside the notch at 7:02 AM." Capped at 15ch (13ch under 900px) and `text-wrap: balance`d, so it always breaks into two or three short lines.
- **Headline** (weight 500, 1.06rem, `SOFT 30 / opsz 24`): the masthead title. Deliberately small — the site's name is not the loudest thing in the viewport, the morning is.
- **Title** (weight 400, 2.15rem, line-height 1, `SOFT 30 / opsz 60`): the alignment score numeral, with its `%` sign at 0.55em in Land Ink. The same face appears at 1.14rem (`opsz 40`) for the date in each morning cell and at 0.95rem for the per-morning score.
- **Body** (weight 400, 16px, line-height 1.55): the verdict headline and the date/window line, in First Light Ink. Measure caps between 72ch and 110ch on desktop and tightens to 40ch under 900px.
- **Caption** (weight 400, 0.84rem, line-height 1.5): outlook lines, window detail, the validation banner, all in Land Ink. The colophon runs slightly smaller at 0.79rem.
- **Label** (weight 400, 0.72rem, tracking 0.1em, uppercase, Land Ink): rail labels (MORNING, LIGHT), the "JUMP TO" label, the mornings heading. The BEST/BACKUP flags are the same label at 0.68rem with 0.12em tracking, in amber.

### Named Rules

**The Two Axes Rule.** Every Fraunces declaration states `font-variation-settings` explicitly, and `opsz` tracks the rendered size: 120 for the sky headline, 60 for the score numeral, 40 for cell dates, 24 for the masthead. A Fraunces setting without an `opsz` is a bug, not a shortcut.

**The One Display Voice Rule.** Fraunces appears on the display headline, the masthead, and numerals. Everything else — every control, every outlook line, every caption — is Inter. Do not reach for the serif to add emphasis.

**The Tabular Time Rule.** Anything that changes while the visitor scrubs — clock times, dates, percentages, rail readouts — sets `font-variant-numeric: tabular-nums`, so scrubbing never makes the layout twitch.

## Layout

The page is two regions separated by a measured horizon. Four fixed, full-viewport layers stack behind everything: the sky gradient (z 0), the wide bloom (z 1), the sun-core bloom (z 2), and the SVG scene carrying stars, sun track, terrain, rim light and the notch bearing mark (z 3). The content column (z 4) scrolls over them.

The ridge line sits at 53dvh at 900px and above, 58dvh below. On every resize, on `ResizeObserver` fire, and once `document.fonts.ready` resolves, the scene measures where that line lands and sets the land block's top margin so the instrument starts exactly 30px under the drawn ridge. The land carries the ground colour edge to edge — it has to reach the viewport sides, or the sky shows through the gutters as the page scrolls.

Horizontal rhythm comes from one gutter token, `--pad: clamp(1.15rem, 3.6vw, 3rem)`, applied to the masthead, the verdict, and the land. Measure is controlled per block rather than by a global container: masthead 62ch, colophon and verdict panel copy 72ch, the date line 104ch, the outlook 110ch. The verdict block is capped at `min(40rem, 52vw)` on desktop so the headline never runs across the sun.

Below the ridge the instrument stacks: the particulars row (score plus copy, a `flex` row that wraps at 22rem), the two rails, the jump row, then a two-column verdict panel at `1.55fr / 1fr` — mornings grid on the left, colophon on the right. The mornings grid is `repeat(auto-fit, minmax(6.5rem, 1fr))` with a 1px gap over a rule-coloured background, which is what draws the hairlines between cells.

One breakpoint at 900px changes the shape rather than just the scale: rails restack to label-and-readout over a full-width track, the verdict panel collapses to one column, the display headline tightens to 13ch, body measures drop to 40ch, and the mornings grid becomes its own horizontal rail — five fixed 8.75rem cells with `scroll-snap-type: x proximity` and `overscroll-behavior-x: contain`. The scene's framing has a second, internal threshold at 760px, where it narrows the azimuth span it will hold.

## Elevation & Depth

This system is flat by construction, and its depth is pictorial rather than material. Distance comes from the sky gradient, the terrain silhouette, a blurred haze band tucked behind the ridge whose opacity rises with the sun, and the rim light that brightens only where the sun is about to break. Nothing in the interface floats: no cards, no panels, no raised surfaces, no hover lift. Regions are separated by 1px rules and by the mornings grid's 1px gap.

### Shadow Vocabulary

- **Thumb glow** (`box-shadow: 0 1px 10px 2px color-mix(in oklab, var(--amber) 45%, transparent)`): the only shadow in the system, on the two range thumbs. It is not elevation — it is the same sun-glow the scene paints, so the handles read as small pieces of the light the page is about.

### Named Rules

**The One Shadow Rule.** The amber thumb glow is the entire shadow vocabulary. Anything else that wants depth gets a hairline rule, a background mix, or nothing.

**The Hairline, Not the Card Rule.** Group content with a 1px `--rule` line or a 1px grid gap over `--rule`. Do not introduce a card, a panel, a filled container, or a border heavier than 1px on the visitor-facing page. Hover feedback is a background `color-mix` shift (`--ink` at 7–12%), never a lift and never a shadow.

## Shapes

Corners are close to square and geometry is drawn, not decorated. The radius scale is short and mostly small: 0 on the mornings grid cells and their container (the grid's hairlines depend on it), 2px on the placeholder mark, the candidate badge, the scene mini-map and the default focus ring, 3px on buttons and the date input, 6px on the inset focus ring of a range track, and a full circle only on the two 15px rail thumbs.

Lines carry the form language. Every rule is 1px in `--rule`; the meters are 2px bars with a square left edge and a 2px right cap on the fill; the rails are a 1px track inside a 44px hit area; the alignment windows appear as small amber tick blocks drawn straight onto the morning rail, so five years of coming mornings are visible at a glance. In the scene, the sun track is a hairline that turns to a `2 6` dash where it passes behind the mountain, and the notch's bearing mark is a `3 5` dashed vertical line dropped from the sky to the ridge — the only dashed strokes in the system, both meaning "this is inferred, not observed".

## Components

### Buttons

- **Shape:** near-square (3px radius), 44px minimum in both axes.
- **Default:** First Light Ink on a 6% ink wash, hairline `--rule` border, 0 0.8rem padding, 0.86rem Inter with tabular numerals.
- **Hover:** the wash goes to 12%. No movement, no shadow.
- **Focus:** 2px amber ring, 3px offset.
- **Variants:** there is one button style. `− day`, `+ day`, `Today`, `Best morning` and the `Pause the sky` toggle all share it; nothing in the system has a filled primary button, because the amber accent is reserved for signal.
- **Pressed (toggle only):** `Pause the sky` is the one button that holds a state, and it holds it in `aria-pressed` — its name never changes with it. Pressed, it takes the same 9% amber wash the currently scrubbed morning cell carries (16% on hover), because a stopped sky is a selection like any other. It is the last control in the jump row, and it leaves the page entirely under reduced motion, when there is nothing left to pause.

### Inputs

- **Style:** the native `input[type="date"]`, styled to match the buttons exactly — same wash, same hairline, same 3px radius, same 44px height, tabular numerals.
- **Picker glyph:** `color-scheme: dark` already renders it light; a `sepia/saturate/hue-rotate` filter tints it amber so it belongs to the accent.
- **Focus:** 2px amber ring, 3px offset.

### Rails (signature)

Two `input[type="range"]` controls, MORNING and LIGHT, are the flagship interaction. Each is a three-column row — uppercase label, 44px track, right-aligned tabular readout (min 12ch) — collapsing under 900px to label-and-readout above a full-width track.

- **Track:** 1px. The morning rail's track is transparent so the window ticks read through it; the light rail fills its elapsed portion with amber at 60% up to a `--p` percentage the rail writes itself. The light rail's lower bound is the selected morning's own reachable darkness — the scene derives it per date and hands it over with the crossing, so `min` and the fill fraction both move when the date does; the upper bound is a fixed +15.
- **Thumb:** a 15px amber circle with the thumb glow. Both `::-webkit-slider-thumb` and `::-moz-range-thumb` are specified.
- **Ticks:** the ten computed alignment windows draw as amber 55% blocks on a 1px `--ink-land` 34% baseline, inset 9px so they align to the thumb's travel.
- **Focus:** 2px amber ring inset 6px with a 6px radius, so the ring hugs the track rather than the 44px hit area.
- **Readouts:** the morning rail reads "Wed, Sep 23 2026"; the light rail reads "7:04 AM · 2 min after", and "first light" exactly at t = 0.

### Mornings Grid (signature)

The window's strongest mornings as a row of pickable cells; picking one scrubs the sky to that morning.

- **Cell:** a full-width `button` with no radius and no border, 74px minimum height, on the ground colour. Contents in order: flag, date (Fraunces `opsz 40`), crossing phrase, an `alignment / NN%` footer row, the meter, then the visibility or climatology line.
- **Separators:** a 1px grid gap over a `--rule` background, plus a 1px rule above and below the grid. Five cells must share one row on desktop; a wrapped orphan row exposes the gap colour as a slab.
- **States:** hover is a 7% ink wash; the currently scrubbed morning carries `aria-current="true"` and a 9% amber wash. No selected border, no shadow.
- **Flags:** BEST and BACKUP are amber uppercase labels at 0.68rem/0.12em with a reserved 1.15em line, so cells without a flag keep the same rhythm.

### Meters

A single-hue score bar in two sizes: 10rem × 2px in the particulars, full-width × 2px in each cell. The track is amber at 12%; the fill is `color-mix(in oklab, #ffcf8a <score>%, var(--amber-deep))` at `<score>%` width, so lightness rises monotonically with the number and the bar reads correctly without colour vision. Always `aria-hidden` — the number beside it is the accessible value.

### Placeholder Mark

`<mark>` and the placeholder marker share one treatment: amber at 20% behind text mixed 80% amber into ink, 2px radius, weight 500. It exists so an uncomputed figure renders as a visible placeholder instead of a fabricated number, and it is the only highlight in the system.

### Validation Banner

An amber note pinned under the masthead when the notch geometry has not been eye-validated — as loud as anything outside the scene is allowed to get. A 1px top rule in amber at 34%, 0.84rem copy mixed 74% amber into ink, capped at 64ch. It renders only while validation is pending; the shipped homepage does not currently show it.

### Candidates Page (owner-facing)

The one surface with boxes. Each candidate is a hairline-bordered block (1px `--rule`, 0.75rem 1rem padding) in a single 60rem column; the selected candidate takes an amber 55% border, a 4% ink wash, and an outlined uppercase amber badge at 2px radius. Its mini silhouette draws on the `--s2` sky stop with the notch stroked in amber. The exception is deliberate and stays here: it is a comparison table for the owner, not the neighbour-facing page.

### The Scene (signature)

A full-viewport SVG over three fixed gradient layers, drawn from the site's own horizon profile: a deterministic star field whose opacity fades out between −11° and −3.5° sun altitude, about a quarter of what the frame holds twinkling (~65 groups of 1356) and a shooting star crossing it every 8–20 seconds — 260 stars fill the frame, and a further 1096 wait outside it so the field has sky to spare when it turns; the sun's rise path as a hairline, dashed where it is clipped behind the terrain; the sun disc on a three-stop radial gradient (`#fff3d8` → `#ffc06a` → `#ff9a3c`); the terrain path filled with the same colour as the instrument's background; a blurred haze band behind the ridge; and a two-pass rim light (7px blurred at 60% opacity, 1.4px sharp at 50%) whose gradient is re-anchored on the sun's x position every frame so only the stretch of ridge the sun is behind lights up. Vertical relief is exaggerated 1.6× and the colophon says so in words.

**Motion.** All of the motion in this system lives in the scene; the stylesheet declares no transitions on the interface chrome. Five behaviours:

- **The light comes up** — the one authored moment. On boot the light starts at the morning's own floor (the offset where the sun has sunk to −11°, about −75 minutes on a window peak), holds there for 900ms so the stars are something the visitor sees rather than something they miss, then eases to its rest position (+2 minutes past the published crossing) on an exponential-out curve (`1 − 2^(−9p)`), taking the sky, the blooms, the stars, the rim and the rail readout with it. The rise is timed from the floor at a fixed 16.7 minutes of light per second — about 4600ms from −75 — so a deeper morning takes longer rather than sweeping faster.
- **The breathing frame** — the view always holds both the notch and the sun, so the azimuth span and centre chase their targets at 0.28 per frame, zooming to a telephoto V on alignment mornings and pulling wide when the sun rises far north of the notch.
- **The sky turns** — moving the light rail turns the whole star field about the north celestial pole at the sidereal rate, 0.2507° per minute, anchored so the field sits square at the published crossing. The pole projects through the same azimuth/altitude mapping as everything else in frame — due north, at the observer's latitude — which on this east-facing view lands off the upper left, so winding back toward night carries the stars down and to the left, and running forward to dawn lifts them up and to the right, the way they really rise over an eastern ridge. The pole's true projection is far too distant to pivot on (at a telephoto span it is tens of thousands of pixels out, and a turn from there is almost pure translation), so the direction is kept exact and only the distance is brought in — as far out as the seeded margins can carry without a corner of the sky coming up bare, solved per frame from the deepest offset the morning reaches. This is positional state, not ambient motion: it follows the rail, so it runs under reduced motion and the pause control does not touch it.
- **The twinkle** — a seeded ~4.8% of the field (a quarter of the 260 the frame actually holds, spread over all 1356) breathes on its own 4–8s cycle, each star starting mid-breath so the field is never in unison. The breath is deliberately barely there — a sixth of the star's own light, down to 0.84 and back — because a night sky shimmers and does not blink. The animation rides a wrapping `<g>` per star, because the seeded depth is a presentation attribute that any author rule animating `opacity` would beat and flatten.
- **The shooting stars** — one streak every 8–20 seconds, scheduled by `setTimeout` and never by a standing rAF loop, drawn in the field's own ink inside the same group so it fades with the dawn. The scheduler suspends while the tab is hidden and while the scene is ambient-paused, and any streak in flight is removed on the spot.

Under `prefers-reduced-motion: reduce` the entrance is skipped entirely (the scene renders at rest and does not dwell), the frame ease jumps to 1 (instant), the cloud drift and the twinkle are switched off with an explicit `animation: none`, no streak is ever scheduled, and a global rule clamps every remaining transition and animation to 0.01ms. The sky's turn is the exception, and deliberately: it is where the light is, not something the sky does on its own, and suppressing it would leave the stars in a position their morning never had.

The preference is read at use time, never captured at construction: switching it on part-way through the entrance lands the light at rest on the next frame, and switching it off hands the sky back to the pause toggle's own state. Everything ambient — all three decks, the twinkle, the streaks — also stops from the `Pause the sky` toggle at the end of the jump row (WCAG 2.2.2), which hides itself while the preference is on, since a still sky has nothing to pause. The turn is not on that list either: a paused sky still answers the rail, or the control would be quietly editing the morning rather than stilling it.

### Named Rules

**The 44px Rule.** Every interactive control is at least 44px in both axes, including the rail hit areas. The automated a11y gate enforces it; no variant trades it away.

**The Native Controls Rule.** The scrubber is built on native elements — range inputs, buttons, a native date input — and stays that way. This is a product accessibility commitment, not a style preference. Restyle them freely; never replace them with custom widgets.

**The Amber Ring Rule.** Focus is always a 2px solid amber outline: 3px offset on buttons, inputs and links; inset 6px with a 6px radius on rail tracks. No other focus treatment exists, and browser surfaces are styled to match — amber selection at 34%, amber caret, a Land Ink scrollbar.

## Do's and Don'ts

### Do:
- **Do** let the scene own the sky: read `--s0…--s4`, `--land-bg`, `--bloom-*` and `--star-op`, and let `src/lib/sky-palette.ts` write them.
- **Do** add any new text or graphic colour to `tests/contrast-tokens.test.ts` and check it against every sky stop and terrain state.
- **Do** keep warmth at the sun's azimuth — blooms, rim, core — and keep copy that sits high in the sky on `--ink-sky`.
- **Do** spend amber only on signal: the sun, the notch mark, the current selection, the control in hand.
- **Do** separate regions with a 1px `--rule` line or a 1px grid gap over `--rule`.
- **Do** state `opsz` (and `SOFT`, outside numerals) on every Fraunces declaration.
- **Do** use `font-variant-numeric: tabular-nums` on anything that changes while scrubbing.
- **Do** build controls on native elements, at 44px minimum, with the amber focus ring.
- **Do** gate any new motion on `prefers-reduced-motion` the way the scene's entrance and frame ease are — and switch looping animations off with an explicit `animation: none`, never by leaning on the global 0.01ms clamp, which turns an infinite animation into a strobe.
- **Do** render an uncomputed figure as the visible placeholder mark rather than a number.

### Don't:
- **Don't** hard-code a sky, bloom, or ground colour in CSS, or assume a fixed background behind copy above the ridge.
- **Don't** paint warmth across the whole horizon, or give any surface a warm background.
- **Don't** add a card, a panel, a filled container, or a border heavier than 1px to the visitor-facing page.
- **Don't** add a second `box-shadow`; the amber thumb glow is the whole vocabulary.
- **Don't** answer hover or selection with a lift, a scale, or a shadow — use a background `color-mix` shift.
- **Don't** replace a native control with a custom widget, or drop a control below 44px.
- **Don't** use Fraunces for emphasis inside body copy, or set it without `opsz`.
- **Don't** introduce a radius above 3px on anything that is not a rail thumb.
- **Don't** add a CSS transition to the interface chrome; motion belongs to the scene.
- **Don't** let the mornings grid wrap to a second row on desktop — a wrapped orphan exposes the gap colour as a slab.
