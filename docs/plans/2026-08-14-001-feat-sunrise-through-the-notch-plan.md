---
title: Sunrise Through the Notch - Plan
type: feat
date: 2026-08-14
deepened: 2026-08-14
topic: sunrise-through-the-notch
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-brainstorm
execution: code
---

# Sunrise Through the Notch - Plan

## Goal Capsule

- **Objective:** Ship a public, Netlify-hosted web app that tells Goat Hill (Kirkland, WA) neighbors which mornings the sun will rise inside the V-shaped notch in the Cascades east of the neighborhood, and whether the weather will let them see it.
- **Product authority:** This document, from the 2026-08-14 brainstorm dialogue with the product owner. No surrounding work areas exist; this is the whole product.
- **Execution profile:** Greenfield TypeScript app. A build-time data pipeline (terrain, astronomy, almanac, social card) plus a static homepage and two Netlify Functions. No API keys or secrets anywhere (R11).
- **Stop conditions:** Stop and surface to the owner if: a keyless data source starts requiring a key or payment; the computed horizon shows no notch candidate in the 60-120° span; or the Vite Plus beta blocks a build step and the KTD1 fallback also fails.
- **Tail ownership:** Geometry validation (F3), climatology figures (R5), and first-window observation belong to the owner after implementation. Implementer-done is the Definition of Done; launch waits for F3 sign-off.
- **Open blockers:** None.

---

## Product Contract

### Summary

A function-backed web app whose homepage renders the actual eastern horizon silhouette from a fixed Goat Hill viewpoint — derived from open terrain data — with the rising sun's path overlaid, scores every morning by how centered the sunrise is in the notch combined with the sunrise cloud forecast, and publishes a subscribable calendar feed of the alignment windows. No API keys, no accounts. The horizon profile and almanac are computed at build time and shipped as static data; the two functions only merge live weather into the verdict and serve the calendar feed.

### Problem Frame

From Goat Hill, a V-shaped mountain pass is visible due east in the Cascades, in the direction of the South Fork Tolt Reservoir. On a handful of mornings each year the sun rises directly inside the V — an epic sight the product owner has witnessed only a couple of times in five years, because nothing signals in advance which mornings are worth being awake for. The alignment itself is predictable astronomy, but the area's frequent morning cloud cover means a predicted alignment day is often not a visible one. Neighbors currently have no way to know either fact.

### Key Decisions

- **Function-backed architecture with the horizon silhouette as the centerpiece UI.** (session-settled: user-directed — chosen over the recommended zero-ops static build: accepts more operational surface to keep room for alerts and per-visitor viewpoints later.) Governs R2, R10.
- **Graded alignment window, not a binary alignment day.** (session-settled: user-approved — chosen over strict binary and any-contact definitions: a scored window gives neighbors backup mornings when clouds kill the peak day.) Governs R3, R6.
- **Site plus subscribable calendar feed; no notifications.** (session-settled: user-directed — chosen over site-only and over email/push alerts: neighbors' own calendars do the reminding with no subscriber list to operate.) Governs R9.
- **One fixed viewpoint for the whole neighborhood.** (session-settled: user-directed — the owner supplied a street address over per-visitor map pins: at ~42 km to the ridge, everyone on the hill sees the alignment within a fraction of a degree.) The shipped app carries geocoded coordinates only, never the address string; the owner confirmed that coordinate precision may be public. Governs R1.
- **Notch geometry is derived from terrain data, then confirmed by eye.** (session-settled: user-approved — the owner does not know the pass's name; they supplied a direction anchor (South Fork Tolt Reservoir, 47.701505, -121.653360) and the horizon profile is computed from open elevation data seeded by that bearing, then validated visually before launch.) Governs R1, R2.
- **Date scrubbing is a slider with day steppers and a native date picker.** (session-settled: user-directed — chosen over a swipe carousel and a date-picker-only pattern: native controls keep the flagship interaction keyboard- and screen-reader-accessible while preserving the continuous scrub feel.) Governs R2.
- **Link-only distribution: the site is permanently noindexed.** (session-settled: user-directed — chosen over lifting noindex at launch: this stays a neighborhood site reached by shared link, never by search, before and after validation.) Governs R17.

```mermaid
flowchart TB
  DEM[Open terrain data] --> HP[Horizon profile and notch geometry]
  HP --> ALM[Alignment almanac: per-day scores and sunrise times]
  ALM --> SIL[Silhouette view with sun path]
  ALM --> ICS[Calendar feed of alignment windows]
  ALM --> V[Morning verdict]
  WX[Keyless weather forecast] --> V
```

### Actors

- A1. Neighbor — any visitor on Goat Hill deciding whether tomorrow (or a coming morning) is worth waking up for.
- A2. Owner — maintains the site, validates the computed geometry against what they actually see.

### Requirements

**Alignment (astronomy and geometry)**

- R1. The app computes the eastern horizon profile from the fixed viewpoint using open, keyless elevation data across a wide eastern azimuth span (roughly 60–120° true), enumerates every candidate notch it finds, and derives the selected notch's azimuth range and ridge elevation angles. The bearing toward 47.701505, -121.653360 (~91° true, ~42.6 km) seeds the search; A2 selects the correct notch from the candidates during F3 (at least one is expected, possibly several).
- R2. The homepage renders that horizon silhouette with the sun's rise path overlaid for a selected date, and lets A1 scrub through dates to watch the track move relative to the notch.
- R3. Every day of the year receives an alignment score from 0 (sun rises fully behind a shoulder) to 100 (sun emerges dead-center in the V), with alignment windows expected near the March and September equinoxes; exact dates come from the computed geometry, not an assumed calendar. An alignment window is a contiguous run of days whose score meets or exceeds a window threshold (KTD6 sets it).

**Visibility (weather)**

- R4. For mornings within the reliable forecast horizon (~10 days), the app shows a visibility outlook based on forecast cloud cover at sunrise time, sampled at points along the sightline — including over the ridge itself, not only at the viewpoint — and combined into one outlook, from a keyless weather provider.
- R5. For alignment-window mornings beyond the forecast horizon, the app shows static per-window climatology copy — a clear-morning figure A2 computes once offline (e.g., "late-March mornings here are clear about one in four") — labeled as climatology rather than forecast. No live historical-data integration ships in the app.

**Verdict and presentation**

- R6. During an alignment window, the homepage leads with a plain-language verdict for the next few mornings combining alignment score and visibility (e.g., which morning is best and which is the backup). The published sunrise time is the moment the sun's upper limb clears the computed ridge line at the notch azimuth, not flat-horizon almanac sunrise. "Leads" means reading order: the silhouette (R2) keeps the top visual anchor and the verdict is the first line of copy on or immediately adjacent to it. The verdict notes that predictions cover the shared distant horizon and each viewer needs their own unobstructed line due east.
- R7. Outside alignment windows, the homepage says when the next window opens and points A1 to the calendar feed.
- R8. The UI is mobile-first, meets WCAG 2.2 AA, and carries a Pacific Northwest-inspired visual design.

**Calendar feed**

- R9. The app serves a subscribable iCal feed of alignment-window mornings (with score and sunrise time in each event), covering at least the current and next calendar year so subscriptions never look empty.

**Platform and quality**

- R10. The app deploys to Netlify with Netlify Functions serving the weather-merged verdict and the calendar feed.
- R11. The app requires no API keys or secrets of any kind; all data sources are open and keyless.
- R12. Astronomy and scoring logic is implemented as pure, unit-tested functions checked against independently published sun-position values; at least one test asserts that published ridge-crossing times differ from flat-horizon sunrise by the offset the computed ridge elevation angle predicts. The UI has automated accessibility checks.
- R13. The toolchain uses current LTS Node and current TypeScript, with Vite Plus as the preferred build tool.
- R14. Both function endpoints serve from a shared server-side cache with a minimum TTL (on the order of 15 minutes for the verdict, 24 hours for the calendar feed) and set matching cache headers, so upstream weather calls and function invocations stay bounded by time rather than by request volume. KTD8 selects the mechanism.
- R15. Every function request parameter is parsed and range-checked before use; dates are accepted only as ISO calendar dates within the almanac's covered years, and anything else is rejected rather than forwarded to the upstream provider.

**Reach**

- R16. The site serves a social-card link preview (Open Graph image) generated from the silhouette, captioned with the next window's dates and a one-line alignment pitch. The caption is weather-independent so cached previews never carry a stale forecast; a single link posted to a neighborhood thread carries the pitch without A2 having to explain it.
- R17. Every page carries a robots noindex directive at all times; the site is distributed by shared link only.

### Key Flows

- F1. Picking a morning
  - **Trigger:** A1 opens the site during an alignment window.
  - **Steps:** Homepage shows the verdict for coming mornings (R6); A1 scrubs the silhouette to compare days (R2); A1 decides which morning to wake up for.
  - **Outcome:** A1 knows the best morning, its backup, and the exact sunrise time.
- F2. Subscribing ahead
  - **Trigger:** A1 visits outside a window (R7).
  - **Steps:** Site names the next window and offers the calendar feed URL (R9); A1 subscribes in their own calendar app.
  - **Outcome:** Future windows appear in A1's calendar without revisiting the site.
- F3. Validating the geometry
  - **Trigger:** First deploy, before the site is shared with neighbors.
  - **Steps:** A2 reviews the candidate notches from R1 on the candidates page and selects the one they have seen (U11); A2 compares the rendered silhouette (R2) against the real view east; discrepancies (trees, structures, data error) are corrected before launch.
  - **Outcome:** The silhouette is trusted, or the launch waits.

### Acceptance Examples

- AE1. **Covers R6, R4.** Given a morning inside an alignment window with a mostly clear sunrise forecast, when A1 opens the site the evening before, then the homepage leads with a go-look verdict naming that morning and its sunrise time.
- AE2. **Covers R6, R3.** Given the peak alignment morning is forecast overcast but two days later scores 85 with a clearer forecast, when A1 opens the site, then the verdict recommends the later morning as the better bet rather than only reporting the peak day. The specific score is illustrative until the notch's measured angular width fixes the real day-to-day falloff.
- AE3. **Covers R7, R9.** Given a visit in mid-June (no window active), when A1 opens the site, then it states when the next window opens and offers the calendar feed.
- AE4. **Covers R4, R5.** Given the weather provider is unreachable, when A1 opens the site, then alignment scores, sunrise times, and the silhouette still render, with visibility marked unavailable rather than the page failing.
- AE5. **Covers R3, R1.** Given the computed geometry, when the almanac is generated, then alignment windows fall out of the horizon profile itself — if the notch geometry shifts the windows away from the equinox dates, the computed dates win.

### Success Criteria

- At the first alignment window after launch, the predicted peak mornings match reality: the sun visibly rises in the V on the days the app said it would (A2 confirms by observation).
- A2 signs off on the silhouette matching the real view before the site is shared (F3).
- The owner and at least a few neighbors actually use it to pick a morning during that first window.
- If every morning of the first window is unobservable (overcast), observational confirmation defers to the next window; a missed September 2026 window defers it to late March 2027.

### Scope Boundaries

**Deferred for later**

- Evening-before notifications (email or push) — the function backend deliberately leaves room for this.
- Per-visitor viewpoints or map pins.

**Outside this product's identity**

- A general-purpose sunrise-alignment tool for arbitrary locations. This is Goat Hill's notch site; generalizing it would trade the fixed-viewpoint simplicity and the neighborhood identity for complexity nobody asked for.
- Accounts or any stored visitor data.

### Dependencies / Assumptions

- Open elevation data covers the central Cascades at a resolution fine enough to resolve the notch from ~42 km. **Verified:** AWS Terrain Tiles (Terrarium tiles on public S3, keyless, no rate limit) are 3DEP-derived over CONUS — effectively ~10 m posting, ~0.014° angular resolution at this distance vs. the sun's 0.53° disc (KTD2).
- A keyless weather source provides hourly cloud-cover forecasts ~10 days out, free for this traffic level. **Verified:** Open-Meteo — keyless, non-commercial free tier (10,000 calls/day), hourly cloud cover by layer, 16-day horizon, multi-point batching in one request (KTD7). The one-time offline climatology figure (R5) may use any historical source and is not a runtime dependency.
- The sightline east from the owner's viewpoint is not materially blocked by trees or structures. F3 validates that one viewpoint only; near-field obstructions differ per block across the neighborhood.
- The notch is narrow enough that alignment happens in two windows per year. If the geometry says otherwise, R3's computed dates win (AE5).
- The notch spans materially more azimuth than the sunrise's ~0.6°-per-day drift near the equinoxes; otherwise a window collapses to a single usable morning and the best-plus-backup verdict (R6) degrades. U4 emits this check once the horizon profile exists.

---

## Planning Contract

**Product Contract preservation:** restructured and extended, user-confirmed — R16 reworded (social card carries a weather-independent alignment pitch, not the live weather verdict); R17 added (permanent noindex); two Key Decisions added (date-scrub pattern governing R2; link-only distribution governing R17); R3's and R14's open parameters now cite their owning KTDs; the Dependencies items marked "unverified" are resolved with research findings; the brainstorm's Outstanding Questions and the date-scrub review item are resolved into this contract. All other requirements are unchanged in meaning; stable IDs preserved.

### Key Technical Decisions

- KTD1. **Toolchain: Vite Plus (beta) on Node 24 LTS and TypeScript 7.0.** (session-settled: user-directed — chosen over plain Vite 8 + Vitest: honors R13's stated Vite Plus preference, accepting beta churn.) Vite Plus is MIT-licensed with no account or license key, so R11 holds. Contingency: if the beta blocks a build step, fall back to plain Vite 8 + Vitest and record the deviation in the README. All verification commands are exposed as npm scripts so the runner choice stays swappable.
- KTD2. **Terrain source: AWS Terrain Tiles (Terrarium-encoded PNGs on public S3).** Keyless, unlimited, 3DEP-derived (~10 m) over the Cascades — the only candidate that is bulk-fetchable with no key and no rate limit. Decode per the Tilezen spec: `elevation = (R*256 + G + B/256) - 32768`. Attribution (USGS/Tilezen) rendered in the site footer. Fallbacks if the bucket disappears: USGS 3DEP COG, Copernicus GLO-30. Implements R1.
- KTD3. **Horizon algorithm: per-azimuth ray marching with curvature and refraction correction.** For each azimuth 60–120° at 0.05° steps, sample elevation along the great-circle ray every ~30 m out to 80 km; apparent elevation angle per sample is `atan(Δh/d - d/(2·R_eff))` with `R_eff = R/(1-k)`, k = 0.13 (at 42.6 km the correction is ~0.16°, about a third of the sun's disc — material, applied per sample). The horizon at an azimuth is the max angle along its ray. Candidate notches are local depressions between shoulder maxima; all are enumerated for F3. Computed once by a build script; `data/horizon.json` and `data/candidates.json` are committed so builds are deterministic and never refetch tiles. Implements R1.
- KTD4. **Static almanac, thin functions.** A build step derives a per-day almanac (ridge-crossing time, sun azimuth at crossing, score) for the build year through build year + 4, shipped to the client as static JSON and read by both functions. Date scrubbing is fully client-side; only the verdict (live weather) and the calendar feed hit functions. The five-year span removes the year-rollover cliff (feed always finds current + next year) without scheduled rebuilds — which would need a tokened build hook, violating R11's spirit. The almanac regenerates on every deploy, so any deploy rolls coverage forward. Functions read the almanac through the function bundler (ESM JSON import, or `included_files` in `netlify.toml`); the build sequence generates the almanac before function bundling so the import never dangles. Implements R2, R3, R9, R14.
- KTD5. **Astronomy: `astronomy-engine`, tested against NOAA solar-calculator values.** Pure, deterministic, TypeScript-native, sub-arcminute accuracy, with altitude-crossing search — exactly the shape R12 requires. Published sunrise is the crossing where the sun's upper limb (center altitude + 0.267° semidiameter, refraction on) clears the horizon profile at the sun's current azimuth. Reference values for tests come from the NOAA solar calculator (Meeus-based), cross-checkable against USNO. The library is bundled client-side too, to draw the sun path for any scrubbed date — but the almanac is authoritative for published crossing times and the marker position; client astronomy draws only the track shape (U5 asserts client-computed crossings match the almanac within ±1 minute). Version pinned; its release cadence is slow but the API is stable and swappable behind `src/lib/astronomy.ts`.
- KTD6. **Scoring formula and window threshold.** With the selected notch's shoulder azimuths `[azL, azR]`, center `azC`, width `W = azR - azL`: score = 0 when the crossing azimuth `az*` falls outside the notch; otherwise `100 × (1 - |az* - azC| / (W/2))`. A window is a contiguous run of days with score ≥ 50. Both the falloff shape and the 50 threshold are tunables to revisit during F3 once the measured notch width fixes the real day-to-day falloff (AE2). Implements R3.
- KTD7. **Weather: Open-Meteo, three sightline points, one batched call.** Sample viewpoint (47.70765, -122.22206), sightline midpoint (~47.7046, -121.9377), and ridge anchor (47.7015, -121.6534) in a single multi-location request for hourly `cloud_cover_low/mid/high`, 10 forecast days. Interpolate linearly between the hours bracketing the ridge-crossing minute. Per-point obscuration = `min(100, low + mid + 0.5·high)`; the outlook uses the worst point (any opaque layer along the path blocks the view), mapped to three tiers (clear-go ≥ 70% clear, maybe 40–70%, poor < 40%). Formula tunable after first-window observation. Documented keyless fallbacks (not implemented): NWS `api.weather.gov`, MET Norway. Implements R4.
- KTD8. **Caching: Netlify durable CDN cache headers only.** (session-settled: user-approved — chosen over the Netlify Blobs/KV candidate named in R14: `Netlify-CDN-Cache-Control: public, durable, s-maxage=900, stale-while-revalidate=1800` (verdict) and `s-maxage=86400` (feed) give one shared cached response across all edge nodes with time-bounded upstream calls, and drop a storage dependency.) Cache keys stay low-cardinality: the verdict sets `Netlify-Vary: query=date` and canonicalizes the date before use, so equivalent URLs share one key; the feed sets `Netlify-Vary: query=` so no parameter varies its key. Degraded responses (AE4, partial data) carry cache headers too, with a shorter `s-maxage` (~300), so an upstream outage never becomes a cache-miss storm. Blobs gets added only if a future need for server-side cache inspection appears. Implements R14.
- KTD9. **Verdict semantics.** All date math anchors to America/Los_Angeles. A morning belongs to its local calendar date and drops from the verdict once its ridge-crossing time passes (at 23:00 the verdict leads with tomorrow; at 09:00 on a window day it leads with the next remaining morning). Seam rule: outside an active window, when a window morning sits within the 10-day forecast horizon, the next-window copy (R7) also carries live outlooks for those mornings — the data exists, so show it. On days with score 0 the published time is labeled "clears the ridge," reserving "in the notch" wording for scoring days. Implements R6, R7.
- KTD10. **Calendar feed shape: `ical-generator`, UTC instants, stable UIDs.** Events are window mornings from the almanac filtered to current + next calendar year at request time. DTSTART is the ridge-crossing instant in UTC (avoids VTIMEZONE fragility across the DST-adjacent March window); UID `alignment-YYYY-MM-DD@<site-host>` is stable across regenerations so subscribed apps diff cleanly; `METHOD:PUBLISH`. Event summary carries score and local sunrise time. The canonical host used in UIDs and advertised URLs is a build-time constant from config — never read from request headers, which are attacker-controlled. Implements R9.
- KTD11. **Social card: rendered at build time to a static PNG.** (session-settled: user-approved — chosen over rendering in a function with the live verdict: crawlers cache cards long after a forecast goes stale, and build-time rendering keeps the resvg native binary out of the Lambda bundle.) `satori` + `resvg-js` run in the build to produce a 1200×630 card from the silhouette with the next window's dates and an astronomy-only pitch line; regenerated each deploy. Implements R16.
- KTD12. **No UI framework: vanilla TypeScript + SVG.** One view, one interaction, a hard accessibility bar — direct DOM/SVG control keeps the bundle small and the accessible names exactly where they're authored. The silhouette is an inline SVG path from the horizon profile; the sun track is a computed overlay path.
- KTD13. **Owner configuration is committed files; validation state is visible.** `config/notch.json` holds the selected candidate id and a `validated` flag — created by U4's build step (schema, loader, loud-fail validation), seeded with the candidate nearest the seed bearing so the almanac builds before F3 selection happens; `config/climatology.json` holds per-window climatology copy (R5). A candidates page renders every enumerated notch for F3 selection. While `validated` is false the homepage shows a "geometry not yet validated" banner. With no accounts or admin surface (R11, scope boundaries), a committed config plus redeploy is the only mechanism that exists — and it versions every geometry decision.

### High-Level Technical Design

Build-time pipeline vs. runtime surfaces — the almanac is the hinge between them:

```mermaid
flowchart TB
  subgraph BUILD["Build time - keyless fetches only"]
    TT[Terrarium tiles on S3] --> BH[horizon build script]
    VP[viewpoint config] --> BH
    BH --> HZ[horizon profile JSON]
    BH --> CAND[notch candidates JSON]
    NC[notch selection config] --> BA[almanac build script]
    HZ --> BA
    BA --> AL[five-year almanac JSON]
    AL --> OGB[social card build script] --> PNG[static OG card]
  end
  subgraph RUN["Runtime"]
    HZ --> UI[homepage: silhouette + scrub + verdict panel]
    AL --> UI
    OM[Open-Meteo forecast] --> VF[verdict function]
    AL --> VF
    VF --> UI
    AL --> CF[calendar feed function]
  end
```

Verdict decision flow (the only stateful logic in the app):

```mermaid
flowchart TB
  REQ[verdict request] --> VAL{ISO date within almanac years?}
  VAL -->|no| REJ[reject, no upstream call]
  VAL -->|yes| MORN[select coming mornings: LA calendar date, drop past ridge-crossings]
  MORN --> HZN{morning within 10-day forecast horizon?}
  HZN -->|no| CLIM[climatology copy, labeled]
  HZN -->|yes| WX[batched sightline forecast, interpolate at crossing minute]
  WX --> OK{provider data}
  OK -->|full| MERGE[alignment x clearness: best morning + backup]
  OK -->|partial| DEGR[viewpoint-only outlook, partial label]
  OK -->|none| UNAV[visibility unavailable, astronomy still served]
```

### Sources & Research

- Terrarium tiles: registry.opendata.aws/terrain-tiles (keyless S3; attribution per github.com/tilezen/joerd) — 3DEP-derived over CONUS.
- Horizon method and curvature/refraction formulas: Towers, arxiv.org/abs/1107.1957; aty.sdsu.edu/explain/atmos_refr/altitudes.html. Prior art (same two-stage architecture): PeakFinder, The Photographer's Ephemeris, Manhattanhenge calculators.
- Open-Meteo limits and variables: open-meteo.com/en/pricing, /en/docs (10k calls/day, hourly cloud layers, 16-day horizon, multi-location batching). Fallbacks: api.weather.gov, api.met.no (both keyless with User-Agent etiquette).
- astronomy-engine: github.com/cosinekitty/astronomy (altitude-crossing search, refraction options). Test oracle: NOAA solar calculator (gml.noaa.gov/grad/solcalc).
- Netlify: docs.netlify.com — Functions v2 (`export default` + `config.path`, `.mts`), durable CDN cache headers, 50 MB function bundle limit (why the OG card renders at build time).
- Vite Plus beta announcement: voidzero.dev/posts/announcing-vite-plus-beta (MIT, no license key).
- Accessibility tooling: Playwright + `@axe-core/playwright`; axe-core issue #1819 (SVG excluded from contrast checks — drives the manual checklist).

### Risks & Dependencies

| Risk | Mitigation |
|---|---|
| Vite Plus beta breaks or churns | KTD1 fallback: plain Vite 8 + Vitest behind the unchanged npm-script contract |
| Terrarium tile bucket disappears | KTD2 fallbacks (USGS 3DEP COG, Copernicus GLO-30); committed horizon artifacts mean runtime never touches tiles |
| Open-Meteo outage or terms change | Degraded verdict stays cached (KTD8), astronomy unaffected (AE4); documented keyless fallbacks in KTD7 |
| Function-invocation flooding on the free tier | Low-cardinality cache keys (KTD8); residual risk accepted — README tells the owner to enable a Netlify usage alert |
| Notch narrower than the daily sunrise drift | U4's build emits a loud check; verdict degrades to single-morning phrasing (Dependencies assumption) |
| `astronomy-engine` slow release cadence | Version pinned; one pure wrapper module keeps it swappable (KTD5) |
| Social card goes date-stale between deploys | Accepted consequence of no scheduled rebuilds (KTD4); README notes any redeploy refreshes card and almanac years |

---

## Implementation Units

| U-ID | Unit | Key files | Depends on |
|---|---|---|---|
| U1 | Project scaffold and deployment shell | `package.json`, `netlify.toml`, `index.html` | — |
| U2 | Terrain pipeline: horizon profile and candidates | `scripts/build-horizon.ts`, `data/horizon.json` | U1 |
| U3 | Astronomy core: sun position and ridge-crossing | `src/lib/astronomy.ts` | U1 |
| U4 | Scoring, windows, five-year almanac | `scripts/build-almanac.ts`, `src/lib/scoring.ts`, `config/notch.json` | U2, U3 |
| U5 | Silhouette view and date scrub | `src/lib/silhouette-path.ts`, `src/silhouette.ts`, `src/scrubber.ts` | U2, U3, U4 |
| U6 | Weather client and verdict function | `netlify/functions/verdict.mts`, `src/lib/weather.ts` | U4 |
| U7 | Homepage: verdict lead, next window, climatology | `src/verdict-panel.ts`, `index.html` | U5, U6 |
| U8 | Calendar feed function | `netlify/functions/calendar.mts`, `src/lib/ical.ts` | U4 |
| U9 | Social card generation | `scripts/build-og.ts` | U4, U5 |
| U10 | Accessibility automation and PNW design pass | `tests/a11y/axe.spec.ts`, `docs/a11y-checklist.md` | U7 |
| U11 | Owner validation kit and launch docs | `candidates.html`, `README.md` | U2, U5 |

### U1. Project scaffold and deployment shell

- **Goal:** A deployable skeleton: Vite Plus project, TypeScript 7 strict, Node 24, Netlify config with function directory and headers, npm scripts that the Verification Contract names.
- **Requirements:** R10, R13, R17 (headers).
- **Files:** `package.json`, `tsconfig.json`, `netlify.toml`, `index.html`, `src/main.ts`, `src/styles.css`, `.gitignore`.
- **Approach:** Vite Plus per KTD1 (fallback path documented there). `netlify.toml` declares the functions directory, the build command sequenced so the almanac exists before function bundling (KTD4), and global headers: `X-Robots-Tag: noindex` (R17), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, and a strict CSP (`default-src 'none'` with `'self'` for script/style/connect and `img-src 'self' data:` — inline SVG in the DOM needs no carve-out). Expose `build`, `test`, `typecheck`, `lint`, `test:a11y`, `horizon` npm scripts.
- **Patterns to follow:** Netlify Functions v2 (`export default` + `config` export, `.mts`); greenfield, no other local conventions exist.
- **Test scenarios:** `Test expectation: none — scaffolding; proven by `npm run build` completing and `netlify dev` serving the page (Verification Contract smoke).`
- **Verification:** `npm run build` succeeds; `netlify dev` serves `index.html` with the noindex meta and all security headers above.

### U2. Terrain pipeline: horizon profile and notch candidates

- **Goal:** A build script that turns Terrarium tiles into the committed horizon profile and the enumerated notch candidates.
- **Requirements:** R1, R11.
- **Dependencies:** U1.
- **Files:** `scripts/build-horizon.ts`, `src/lib/horizon.ts` (types + geometry helpers, shared with runtime), `config/viewpoint.json`, `data/horizon.json`, `data/candidates.json`, `scripts/build-horizon.test.ts`.
- **Approach:**
  1. `config/viewpoint.json` carries lat 47.70765, lon -122.22206, eye height 92 m (ground ~90 m + 2 m observer). Coordinates only — never the address string (Key Decision on R1).
  2. Fetch Terrarium tiles (zoom 13) covering the 60–120° sweep out to 80 km; cache tiles in a gitignored scratch dir.
  3. Ray-march per KTD3; emit horizon profile (azimuth → apparent elevation angle) at 0.05° steps.
  4. Detect candidates: local depressions ≥ 0.3° deep between shoulder maxima; emit each with azimuth range, center, width, depth, and distance-to-ridge.
  5. Commit `data/horizon.json` + `data/candidates.json`; the script is rerun manually only when the viewpoint config changes.
- **Execution note:** After first successful run, report the candidate list and whether one sits near the 91° seed bearing — if none does, stop and surface (Goal Capsule stop condition).
- **Test scenarios:**
  - Terrarium decode: known RGB triple maps to its documented elevation; round-trips at 0 m and negative elevations.
  - Synthetic flat DEM at sea level: horizon angle equals the pure curvature dip (~-0.15° at the far range), no spurious candidates.
  - Synthetic ridge 1,000 m above viewpoint at 40 km: apparent angle matches `atan(Δh/d - d/(2·R_eff))` within 0.01°.
  - Curvature+refraction correction at 42.6 km computes ~109 m apparent drop (k = 0.13).
  - Synthetic double-notch profile: exactly two candidates enumerated with correct widths and centers.
  - Determinism: identical inputs produce byte-identical JSON output.
- **Verification:** `npm run horizon` regenerates identical committed artifacts; unit tests green; candidate report shows ≥ 1 candidate in the eastern sweep.

### U3. Astronomy core: sun position and ridge-crossing search

- **Goal:** Pure functions wrapping `astronomy-engine`: sun azimuth/altitude at a time, sun path for a date, and the ridge-crossing search against a horizon profile.
- **Requirements:** R6 (published time definition), R12.
- **Dependencies:** U1.
- **Files:** `src/lib/astronomy.ts`, `src/lib/astronomy.test.ts`, `tests/fixtures/noaa-reference.json`.
- **Approach:** Thin, typed wrappers per KTD5. The crossing search finds the earliest time after nautical dawn where upper-limb apparent altitude ≥ horizon profile interpolated at the sun's instantaneous azimuth. All functions take explicit times and profiles — no clocks, no globals (R12's purity requirement).
- **Execution note:** Implement test-first against the NOAA reference fixture — the oracle exists before the code.
- **Test scenarios:**
  - Covers R12: sun azimuth/altitude at the viewpoint matches NOAA solar-calculator values within 0.2° for the 2026 equinoxes and solstices at fixed times.
  - Flat-horizon sunrise matches NOAA within ±1 minute for the same dates.
  - Covers R12: for a uniform synthetic ridge of elevation angle θ, the ridge-crossing time lags flat sunrise by the offset θ divided by the sun's altitude-rate at sunrise (≈ climb rate at 47.7°N for that date) within ±2 minutes.
  - Upper limb: crossing time for the limb leads the disc-center crossing by the time equivalent of 0.267°.
  - DST boundary: crossings on the days around the March change render correct America/Los_Angeles wall-clock times.
- **Verification:** Unit suite green; fixture provenance (NOAA URLs and retrieval date) recorded in the fixture file.

### U4. Scoring, windows, and the five-year almanac

- **Goal:** The scoring formula, window derivation, and the build step emitting the static almanac both surfaces and both functions read.
- **Requirements:** R3, R9 (data), R14 (static data enables the thin-function cache posture).
- **Dependencies:** U2, U3.
- **Files:** `src/lib/scoring.ts`, `scripts/build-almanac.ts`, `config/notch.json`, `data/almanac.json` (build output, not committed), `src/lib/scoring.test.ts`.
- **Approach:** Score and windows per KTD6, computed for every day from the build year through build year + 4 (KTD4). This unit creates `config/notch.json` and its loader (KTD13): schema with candidate id and `validated` flag, seeded with the candidate nearest the seed bearing, loud-fail validation on unknown ids — so the almanac builds before F3 selection happens. Each almanac day carries: date, ridge-crossing instant (UTC), crossing azimuth, score, window id if any. The build also emits the notch-width vs. daily-drift check (Dependencies assumption) and fails loudly if a window collapses below two mornings.
- **Test scenarios:**
  - Covers AE5: with a synthetic profile whose notch is offset from due east, windows land where the geometry says — not on assumed equinox dates.
  - Score 100 at dead center, 0 at each shoulder, linear in between; 0 outside the notch.
  - Threshold boundary: a day at exactly 50 is in a window; 49.99 is not; window contiguity splits on a sub-threshold gap day.
  - Leap day 2028-02-29 receives a score; almanac spans exactly build year..+4 with no gaps.
  - Narrow-notch degradation: a notch narrower than 1.2° yields the loud build warning.
  - Malformed `config/notch.json` (unknown candidate id, missing field) fails the build loudly rather than building against a wrong notch.
- **Verification:** `npm run build` emits the almanac; unit tests green; drift check output visible in build logs.

### U5. Silhouette view and date scrub

- **Goal:** The flagship UI: inline-SVG horizon silhouette with the sun's rise path for the selected date, scrubbed by slider + steppers + native date picker.
- **Requirements:** R2, R8 (partially; U10 completes), and the date-scrub Key Decision.
- **Dependencies:** U2, U3, U4.
- **Files:** `src/lib/silhouette-path.ts`, `src/silhouette.ts`, `src/scrubber.ts`, `src/main.ts`, `src/styles.css`, `src/lib/silhouette-path.test.ts`, `src/scrubber.test.ts`.
- **Approach:**
  1. Profile-to-SVG-path-data generation lives in a pure module, `src/lib/silhouette-path.ts` (no DOM) — `src/silhouette.ts` renders it into the page, and the U9 build-time card consumes the same module.
  2. Render the silhouette (azimuth → x, elevation angle → y), notch highlighted, ridge-crossing point marked at the almanac's published time — the almanac is authoritative for the marker (KTD5).
  3. Compute the sun track client-side from bundled astronomy (KTD5); overlay as a second path with the below-ridge portion styled distinctly.
  4. Scrubber per the Key Decision: `input[type=range]` snapped to days across the almanac span, prev/next-day buttons, date label opening a native date input; out-of-range dates clamp with an announced message. `aria-valuetext` carries the human date; the slider is labeled and 44 px-tappable.
- **Test scenarios:**
  - Path-data module: silhouette path matches a fixture profile (snapshot on path data, not pixels); runs without a DOM.
  - Sun track for the fixture date matches astronomy fixture points; below-ridge segment class applied.
  - Crossing marker sits at the almanac fixture's crossing azimuth/time; client-computed crossing agrees with the almanac within ±1 minute (KTD5 consistency).
  - Slider: arrow keys move exactly one day; Home/End reach almanac bounds; steppers match; almanac-edge clamping announced via live region.
  - Date picker: choosing an in-range date updates the track; an out-of-range date clamps and announces.
  - `prefers-reduced-motion` disables the track transition animation.
- **Verification:** Component tests green; manual scrub on a phone-width viewport feels continuous (design pass in U10 refines).

### U6. Weather client and verdict function

- **Goal:** The Open-Meteo sightline client and the verdict endpoint merging almanac and forecast under the caching and validation contracts.
- **Requirements:** R4, R6 (logic), R11, R14, R15.
- **Dependencies:** U4.
- **Files:** `src/lib/weather.ts`, `src/lib/verdict.ts`, `netlify/functions/verdict.mts`, `src/lib/weather.test.ts`, `src/lib/verdict.test.ts`.
- **Approach:** Weather per KTD7 (one batched three-point call, interpolation at the crossing minute, worst-point obscuration, three tiers). Verdict per KTD9 (LA day boundary, drop past crossings, seam rule, best + backup phrasing, unobstructed-view caveat). Function validates per R15 before any upstream call, canonicalizes the date, and sets KTD8 cache headers including `Netlify-Vary: query=date`; degraded responses are cacheable per KTD8. Hardening: upstream fetch has a hard ~3 s timeout and no retry; upstream cloud values are range-checked (finite, 0–100) with malformed payloads routed to the AE4 degraded path; error responses are generic JSON that never echo the submitted parameter or upstream bodies. `verdict.ts` is pure — the function is a thin I/O shell.
- **Test scenarios:**
  - Covers AE1: window morning, clear forecast → go-look verdict naming the morning and its published time.
  - Covers AE2: peak morning overcast, day+2 scores 85 and clearer → verdict recommends day+2 with peak as stated fallback.
  - Covers AE4: provider unreachable → astronomy fields intact, visibility marked unavailable, HTTP 200.
  - Partial data: one sightline point missing → viewpoint-only outlook with partial label.
  - Interpolation: crossing 06:53 between 06:00 (20% cloud) and 07:00 (60%) → ~55% at the crossing minute.
  - Obscuration: low 30 + mid 20 + high 40 → 70 at that point; worst of three points drives the tier.
  - Covers R15: `2026-3-1`, `tomorrow`, SQL-ish junk, and a date outside almanac years are each rejected without an upstream call; a valid in-range ISO date passes.
  - Day boundary (KTD9): 23:00 LA leads with tomorrow; 09:00 on a window day drops the passed morning.
  - Seam rule: 5 days before a window opens → next-window copy plus live outlooks for its in-horizon mornings.
  - Response carries `Netlify-CDN-Cache-Control` with `durable`, `s-maxage=900`, `stale-while-revalidate`, and `Netlify-Vary: query=date`.
  - Degraded (provider-down) response still carries a cache header with the shorter TTL.
  - Upstream payload with NaN or out-of-range cloud values → degraded path, not a crash or a bogus verdict.
  - Rejection responses never contain the submitted parameter value.
- **Verification:** Unit tests green with mocked fetch; `netlify dev` returns a valid verdict JSON and correct headers.

### U7. Homepage: verdict lead, next window, climatology

- **Goal:** Assemble the homepage: silhouette on top, verdict as first copy, next-window state, climatology copy, feed pointer.
- **Requirements:** R5, R6, R7, R16 (meta tags), R17 (meta).
- **Dependencies:** U5, U6.
- **Files:** `index.html`, `src/verdict-panel.ts`, `config/climatology.json`, `src/verdict-panel.test.ts`.
- **Approach:** Reading order per R6: silhouette anchors, verdict is the first line of copy adjacent to it. Outside windows, render R7 copy (per KTD9's seam rule the outlooks may still appear) and the feed URL with subscribe instructions. Climatology copy comes from `config/climatology.json`, always labeled as climatology (R5); ships with a placeholder the owner replaces. Zero-score dates use "clears the ridge" wording (KTD9). If the verdict fetch itself fails, render the astronomy-only state with visibility marked unavailable (same copy as AE4) — the almanac and horizon are already client-side. All dynamic strings render via `textContent`/attribute APIs, never `innerHTML`. OG/twitter meta tags point at the U9 card.
- **Test scenarios:**
  - In-window fixture: verdict precedes all other copy in DOM order; silhouette precedes verdict visually (top anchor).
  - Covers AE3: mid-June fixture → next-window dates and feed link rendered.
  - Beyond-horizon window morning → climatology copy present and labeled "climatology", never "forecast".
  - Placeholder climatology config renders the placeholder marker, not fabricated figures.
  - Unobstructed-view caveat present in the verdict (R6).
  - Verdict fetch failure (network error or non-200) → astronomy-only render with visibility marked unavailable.
  - A hostile fixture string in verdict copy renders inert text, not markup.
  - Noindex meta present; og:image meta points to the social card path.
- **Verification:** Component tests green; `netlify dev` renders both states from fixtures.

### U8. Calendar feed function

- **Goal:** The subscribable iCal endpoint serving alignment-window mornings.
- **Requirements:** R9, R14, R15.
- **Dependencies:** U4.
- **Files:** `netlify/functions/calendar.mts`, `src/lib/ical.ts`, `src/lib/ical.test.ts`.
- **Approach:** Per KTD10 — `ical-generator`, UTC DTSTART at the ridge-crossing instant, stable UIDs with the build-time canonical host (never the request's Host header), `METHOD:PUBLISH`, filter the five-year almanac to current + next calendar year at request time, KTD8's 24 h cache header plus `Netlify-Vary: query=`, `Content-Type: text/calendar; charset=utf-8`. `ical.ts` is pure; the function is a shell.
- **Test scenarios:**
  - Feed contains exactly the window mornings of current + next year; non-window days absent.
  - Event summary carries score and local sunrise time; DTSTART is the UTC crossing instant.
  - UID for a given date is identical across two generations.
  - Round-trip: output parses with an ical parser; `METHOD:PUBLISH` present.
  - Year rollover: with a frozen clock at 2026-12-31 the feed covers 2026+2027; at 2027-01-01 it covers 2027+2028 from the same five-year almanac.
  - March-window events land on correct local wall-clock times across the DST change.
  - Text fields containing CR/LF, `;`, `,` are escaped per RFC 5545 and the feed still parses; no raw CRLF outside line folds.
  - UID host comes from config regardless of the request's Host header.
  - Cache header `s-maxage=86400`, `Netlify-Vary: query=`, and `Content-Type: text/calendar` present.
- **Verification:** Unit tests green; feed from `netlify dev` subscribes cleanly in a real calendar app (manual smoke).

### U9. Social card generation

- **Goal:** The build step rendering the Open Graph card from the silhouette.
- **Requirements:** R16.
- **Dependencies:** U4, U5.
- **Files:** `scripts/build-og.ts`, output `public/social-card.png`, `scripts/build-og.test.ts`.
- **Approach:** Per KTD11 — satori + resvg-js at build time, 1200×630, consuming the pure `src/lib/silhouette-path.ts` module (no DOM needed in the Node build context), with next-window dates and an astronomy-only pitch line from the almanac; regenerated each deploy; never rendered in a function.
- **Test scenarios:**
  - Build emits a 1200×630 PNG.
  - Caption text (from the intermediate SVG) contains the fixture almanac's next-window dates.
  - Caption contains no weather or forecast vocabulary (guards KTD11's weather-independence).
- **Verification:** `npm run build` emits the card; link-preview debuggers (manual smoke) render it.

### U10. Accessibility automation and PNW design pass

- **Goal:** The WCAG 2.2 AA automation, the manual-check checklist, and the Pacific Northwest visual design applied as tokens.
- **Requirements:** R8, R12 (accessibility half).
- **Dependencies:** U7.
- **Files:** `tests/a11y/axe.spec.ts`, `docs/a11y-checklist.md`, `src/styles.css` (design tokens).
- **Approach:** Playwright + `@axe-core/playwright` with WCAG 2.2 AA tags against both homepage states, wired into `npm run test:a11y`. Because axe skips SVG for contrast, `docs/a11y-checklist.md` carries the manual items: silhouette/sun-track contrast in both color schemes, keyboard-only scrub pass, VoiceOver spot-check of slider `aria-valuetext`. Design tokens (color, type scale, spacing) carry the PNW palette; mobile-first layout audit at 360 px.
- **Test scenarios:**
  - Axe: zero violations on the in-window state; zero on the out-of-window state.
  - Focus order: scrubber controls reachable and operable with keyboard only (Playwright).
  - Contrast tokens: text colors meet 4.5:1 against their backgrounds (token-level assertion).
- **Verification:** `npm run test:a11y` green; checklist committed with the two manual passes checked off before F3.

### U11. Owner validation kit and launch docs

- **Goal:** Everything the owner needs to run F3: the candidates page, the unvalidated-geometry banner, and written instructions. (`config/notch.json` itself is created in U4.)
- **Requirements:** R1 (candidate selection), F3, KTD13.
- **Dependencies:** U2, U5.
- **Files:** `candidates.html`, `src/candidates.ts`, `README.md`.
- **Approach:** The candidates page renders every enumerated notch with its azimuth range, width, depth, and a mini-silhouette segment, each labeled with the id to put in `config/notch.json` (U4's loader consumes it). While the config has `validated: false`, the homepage banner states the geometry is unvalidated (KTD13). README documents: the F3 procedure, how to rerun the horizon script, how to compute and fill climatology figures (R5), the Vite Plus fallback note (KTD1), that any redeploy refreshes the social card and almanac years, and a pointer to enable a Netlify usage alert (Risks & Dependencies).
- **Test scenarios:**
  - Candidates page lists every candidate from a multi-candidate fixture with correct metadata.
  - Selecting a different candidate id in config changes the homepage's highlighted notch and almanac input.
  - `validated: false` renders the banner; `true` removes it.
- **Verification:** Unit tests green; README walkthrough executed once end-to-end by the implementer against the real computed candidates.

---

## Verification Contract

| Command | Proves | Applies to |
|---|---|---|
| `npm run build` | Full pipeline: horizon check, almanac, social card, bundle | U1, U4, U9 |
| `npm test` | All unit suites (Vitest), including NOAA-reference astronomy | U2–U9, U11 |
| `npm run typecheck` | TypeScript strict passes repo-wide | all |
| `npm run lint` | Lint clean | all |
| `npm run test:a11y` | Axe WCAG 2.2 AA zero-violation gate | U10 |
| `npm run horizon` | Terrain pipeline reproduces committed artifacts | U2 |
| `netlify dev` (smoke) | Verdict JSON, valid `.ics`, correct cache and security headers, noindex header | U6, U8, U1 |

Quality gates: astronomy within 0.2° / ±1 min of NOAA references; both endpoints reject invalid input without upstream calls; zero axe violations in both homepage states; both functions' responses carry their exact KTD8 cache headers.

---

## Definition of Done

**Global:**

- All eleven units complete with their verification green; every Verification Contract command passes.
- Deployed to Netlify, permanently noindexed (meta and header), functions live, feed subscribable from a real calendar app.
- The computed candidate list contains at least one eastern notch, the candidates page renders it, and the almanac's windows derive from the committed profile (AE5 honored).
- No abandoned or experimental code paths remain in the diff; dead ends removed.
- README carries the owner's F3, climatology, and horizon-rerun instructions.

**Owner tail (outside implementer-done, gates launch, per Goal Capsule):**

- A2 selects the notch on the candidates page and flips `validated` after comparing the silhouette to the real view east (F3).
- A2 fills real climatology figures, replacing the placeholder.
- First-window observation confirms the predicted mornings (Success Criteria).
