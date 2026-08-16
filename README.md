# Sunrise Through the Notch

A Netlify-hosted site that tells Goat Hill (Kirkland, WA) neighbors which mornings the sun rises inside the V-shaped notch in the Cascades due east, and whether the weather will let them see it. The eastern horizon is computed from open elevation data at build time and rendered as an interactive silhouette with the sun's rise path; every morning gets an alignment score, alignment windows ship as a subscribable calendar feed, and two small Netlify Functions merge in the live cloud forecast. No API keys, no accounts, and the site is permanently noindexed — it spreads by shared link only.

## Dev commands

```sh
npm install          # Node 24 LTS, npm >= 11.17
npm run dev          # Vite dev server (static pages only)
netlify dev          # dev server plus the verdict and calendar functions
npm test             # unit suites (Vitest via vite-plus)
npm run typecheck    # TypeScript strict, repo-wide
npm run lint         # oxlint via vite-plus
npm run build        # typecheck + almanac + social card + bundle into dist/
npm run test:a11y    # Playwright + axe WCAG 2.2 AA gate (needs a build served)
npm run horizon      # terrain pipeline (see below — rarely needed)
npm run climatology  # past-mornings clear share from the ERA5 archive (see below)
```

## Before launch: validate the geometry (F3)

The homepage shows a "geometry not yet validated" banner until you finish this. The computed candidate nearest the seed bearing (90.71° true, toward the South Fork Tolt Reservoir) is pre-selected, but only your eyes can confirm it is the V you have actually seen.

1. Open `/candidates.html` on the deployed site (or `npm run dev` locally). It lists every notch the terrain pipeline found — azimuth range, width, depth, distance, and a mini-silhouette of each.
2. Pick the candidate that matches the notch you have seen from the hill.
3. Edit `config/notch.json` and set `candidateId` to that candidate's id, e.g.:

   ```json
   { "candidateId": "notch-091", "validated": false }
   ```

4. Commit, push, and let Netlify rebuild (or run `npm run build` locally first — the build fails loudly on an unknown id). The silhouette, almanac, feed, and social card all follow the configured candidate.
5. On a clear morning, compare the rendered silhouette against the real view east. Shoulders, floor, and the overall shape should match what you see. Trees, structures, or a data error mean the geometry needs correcting before launch.
6. Once it matches, set `"validated": true` in `config/notch.json` and redeploy. The banner disappears. Launch waits for this sign-off.

## Rerunning the horizon pipeline

`npm run horizon` regenerates `data/horizon.json` and `data/candidates.json` from AWS Terrarium elevation tiles. You only need it if `config/viewpoint.json` changes — the artifacts are committed, so normal builds and deploys never touch tiles. Tiles are cached in `.tiles-cache/` (gitignored); reruns read the cache and never refetch. The script prints the candidate list and flags which candidate contains the seed bearing; if it finds no candidate at all, stop and investigate before deploying.

## Climatology (R5)

`npm run climatology` computes the real clear-morning share for both window seasons and writes `config/climatology.json`, which is committed — normal builds and deploys never touch the archive. The script re-derives each of the last ten years' alignment windows from the committed horizon profile (the same astronomy and scoring the almanac uses), pulls hourly cloud layers for the three sightline points from the keyless Open-Meteo ERA5 archive, and scores every historical window morning with the live verdict's own math — worst point along the sightline decides, and "clear" means the same clear-go tier (clearness ≥ 70) the forecast uses. Responses are cached in `.climatology-cache/` (gitignored), so reruns are offline. Rerun it about once a year, or whenever the notch or viewpoint changes, and commit the result.

The written file carries the generated copy sentence, the counted figures, and a per-morning tier matrix the homepage renders as a decorative field of dots. The site always labels all of it as climatology, never as a forecast. You can still hand-edit each `copy` sentence, but never invent numbers, and don't start the string with `PLACEHOLDER` — that's the visible-placeholder trigger the UI falls back to until the script has run. The script refuses to write anything when a season's archive data is too thin to state a figure honestly.

## Previewing cloud rendering (`?sky=`)

The sky only paints clouds for mornings the live forecast covers, which makes the rendering hard to eyeball on demand. Append `?sky=<preset>` to any page URL to paint a chosen cloud state on every morning: `clear`, `veil`, `scattered`, `broken`, `marine`, or `overcast` — or pass explicit layer covers as `?sky=<low>,<mid>,<high>` percentages (e.g. `?sky=85,10,0`). The override runs through the live outlook math, so it shows exactly what a forecast with those layers would paint, and the page shows a visible "Test sky" marker whenever it is active so a screenshot can never pass as a real forecast. Anything unparseable is ignored.

## Setting the production host

Before launch, set the real host in `config/site.json`. It is the build-time canonical host for calendar-event UIDs and advertised URLs (never read from request headers). The `og:url` and `og:image` absolute URLs in `index.html` mirror it — update those too if the host changes.

## Calendar feed

The feed is served at:

```
https://<your-host>/calendar.ics
```

Subscribe to that URL from any calendar app (Google Calendar "From URL", Apple Calendar "New Calendar Subscription"). It carries every alignment-window morning of the current and next calendar year, with score and local sunrise time in each event.

## Redeploys refresh the card and the almanac

There are no scheduled rebuilds. Every deploy regenerates the social card (so its "next window" caption stays current) and rebuilds the five-year almanac starting from the build year, rolling calendar-feed coverage forward. If the card's dates go stale between windows, any redeploy — even an empty one — freshens both.

## Netlify usage alert

The verdict and feed functions sit behind durable CDN caching with low-cardinality keys, but function-invocation flooding on the free tier is a residual risk. In the Netlify dashboard, enable a usage notification (Team settings → Billing → usage notifications) so you hear about anomalous invocation volume before it becomes a bill.

## Toolchain note: Vite Plus beta

The build runs on Vite Plus (beta) per the plan's stated preference. If a beta update breaks a build step, fall back to plain Vite 8 + Vitest: every verification command is an npm script (`build`, `test`, `typecheck`, `lint`, `test:a11y`, `horizon`), so swapping the runner means changing the scripts in `package.json`, not the workflow. Record the deviation here if you do.
