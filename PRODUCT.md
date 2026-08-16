# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Neighbors (primary):** anyone on Goat Hill, Kirkland, WA deciding whether tomorrow — or a coming morning — is worth waking up for. They arrive by a shared link, usually on a phone, often the evening before a candidate morning.
- **Owner (secondary):** maintains the site and validates the computed geometry against what they actually see from the hill.

## Product Purpose

Tell Goat Hill neighbors which mornings the sun rises inside the V-shaped notch in the Cascades due east, and whether the weather will let them see it. The alignment is predictable astronomy the owner has witnessed only a couple of times in five years, because nothing signaled in advance which mornings were worth being awake for — and frequent morning cloud cover means a predicted alignment day is often not a visible one. Success: at the first alignment window after launch, the sun visibly rises in the V on the days the app said it would, and the owner plus a few neighbors actually use it to pick a morning.

## Positioning

The homepage renders the *actual* eastern horizon silhouette from a fixed Goat Hill viewpoint — computed from open elevation data, then confirmed by the owner's eyes — with the rising sun's path overlaid. Every day of the year gets an alignment score (0–100, graded, not binary), so neighbors get backup mornings when clouds kill the peak day. Alignment windows ship as a subscribable calendar feed; live cloud forecasts are sampled along the sightline, over the ridge itself, not just at the viewpoint. No API keys, no accounts, no notifications — neighbors' own calendars do the reminding.

This is deliberately *not* a general-purpose sunrise-alignment tool: it is Goat Hill's notch site. Generalizing it would trade the fixed-viewpoint simplicity and the neighborhood identity for complexity nobody asked for.

## Operating Context

- Reached by shared link only — the site is permanently noindexed, before and after launch, and spreads through neighborhood threads. The social-card link preview (silhouette + next window's dates) carries the pitch so the owner doesn't have to explain it.
- One fixed viewpoint serves the whole neighborhood (~42 km to the ridge; everyone on the hill sees the alignment within a fraction of a degree). The shipped app carries geocoded coordinates only, never the owner's address string; the owner confirmed coordinate precision may be public.
- Alignment windows fall near the March and September equinoxes, but exact dates come from the computed geometry — if geometry shifts the windows, the computed dates win.
- Key flows: pick a morning during a window (verdict + scrub the silhouette); subscribe to the calendar feed outside a window; owner validates geometry on `/candidates.html` before launch (F3).

## Capabilities and Constraints

- Build-time pipeline (terrain → horizon profile → almanac → silhouette, feed, social card) plus a static homepage and two Netlify Functions that only merge live weather into the verdict and serve the calendar feed.
- **No API keys or secrets of any kind** — all data sources are open and keyless. If a source starts requiring a key or payment, stop and surface to the owner.
- No accounts, no stored visitor data, no email/push notifications (deferred; the function backend deliberately leaves room). Per-visitor viewpoints deferred.
- Weather-unavailable degradation: alignment scores, sunrise times, and the silhouette still render with visibility marked unavailable — the page never fails on the upstream provider.
- Published sunrise time is the moment the sun's upper limb clears the computed ridge line at the notch azimuth, not flat-horizon almanac sunrise.
- Function endpoints cache server-side with minimum TTLs and validate every request parameter; upstream calls stay bounded by time, not request volume.
- Terminology: *alignment window* (contiguous run of days at/above the score threshold), *verdict* (plain-language best-morning call combining score and visibility), *climatology* (static per-window clear-morning share, always labeled as such, never as forecast), *notch candidates* (every notch the terrain pipeline found; the owner selects the real one).
- Stack: TypeScript strict, Node 24 LTS, Vite Plus, Vitest, Playwright + axe, Netlify. Astronomy and scoring are pure, unit-tested functions checked against independently published sun-position values.

## Brand Commitments

- Name: **Sunrise Through the Notch**.
- Pacific Northwest–inspired visual design (owner-directed, R8).
- UX copy is *not* locked: the current plain, factual voice is a draft, and future work may rewrite it freely. What is binding is honesty of substance — climatology is always labeled climatology, placeholders render as visible placeholders, and no figures, testimonials, or claims are ever invented.

## Evidence on Hand

- Committed real terrain artifacts: `data/horizon.json`, `data/candidates.json` (from AWS Terrarium elevation tiles; regenerate only if `config/viewpoint.json` changes).
- `config/notch.json`: candidate `notch-091` selected and `"validated": true` — F3 real-view sign-off landed and deployed 2026-08-14. Remaining owner task: first-window observation.
- `config/climatology.json`: real figures, committed. `npm run climatology` computes them from the Open-Meteo ERA5 archive (2016–2025 window mornings, scored with the live verdict's own sightline math); the placeholder-marker rule still guards any future copy that starts with `PLACEHOLDER`.
- Social card generated at build time from the real silhouette (`scripts/build-og.ts`).
- No testimonials, press, or usage data exist — do not fabricate any.

## Product Principles

1. **Computed truth, confirmed by eye.** Geometry comes from open data, but launch waits for the owner to match the silhouette against the real view. When they conflict, reality wins.
2. **Graded, not binary.** A scored window with backup mornings beats a single alignment day that clouds can erase.
3. **Zero-key, zero-account, zero-list.** Every capability must work without secrets, subscribers, or stored visitor data; calendars and shared links do the distribution.
4. **Honest about what it knows.** Forecast, climatology, and placeholder are three different things and the UI never blurs them.
5. **Goat Hill only.** The fixed viewpoint and neighborhood identity are the product; resist generalization.

## Accessibility & Inclusion

Mobile-first, WCAG 2.2 AA, enforced by an automated Playwright + axe gate (`npm run test:a11y`, checklist in `docs/a11y-checklist.md`). The flagship date-scrubbing interaction was deliberately built on native controls (slider, day steppers, native date picker) to stay keyboard- and screen-reader-accessible; preserve that in any redesign of it.

One known exception, open since 2026-08-15: the ambient sky motion (cloud drift, star twinkle, shooting stars) has no in-page pause control, so **WCAG 2.2.2 Pause, Stop, Hide (Level A) is not met**. The `Pause the sky` toggle that met it was removed by request; `prefers-reduced-motion` still stills the sky but is not the in-page mechanism the criterion asks for. Tracked in `docs/a11y-checklist.md`.
