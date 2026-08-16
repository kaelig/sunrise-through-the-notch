/**
 * Climatology build step (R5, KTD13). Run it with `npm run climatology`.
 *
 * For each of the last CLIMATOLOGY_SPAN_YEARS calendar years, this script
 * re-derives that year's alignment windows from the committed horizon profile
 * and notch — the same astronomy and scoring the almanac build uses — then
 * asks the keyless Open-Meteo ERA5 archive for hourly cloud layers over the
 * three sightline points and scores every historical window morning with the
 * live verdict's own math (worst point decides, clear-go means clearness ≥ 70).
 * The counted result, a generated copy sentence, and the per-morning tier
 * matrix land in `config/climatology.json`, which is committed: normal builds
 * and deploys never touch the archive.
 *
 * Archive responses are cached in `.climatology-cache/` (gitignored), so
 * reruns are offline. Fails loudly — nothing written — when a season's data
 * is too thin to state a figure honestly.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  LOS_ANGELES_TIME_ZONE,
  enumerateCalendarDates,
  zonedDateString,
  zonedMidnightUtc,
} from "../src/lib/almanac.ts";
import {
  SEASONS,
  SEASON_SCAN_SPANS,
  assembleClimatology,
  type HistoricalMorning,
  type HistoricalWindow,
  type Season,
} from "../src/lib/climatology.ts";
import {
  WINDOW_SCORE_THRESHOLD,
  alignmentScore,
  deriveWindows,
  type ScoredDay,
} from "../src/lib/scoring.ts";
import {
  forecastFromBody,
  openMeteoArchiveUrl,
  sightlineOutlook,
  type SightlineForecast,
} from "../src/lib/weather.ts";
import { createCrossingSupplier, loadNotchSelection } from "./build-almanac.ts";
import { readHorizonProfile, readViewpoint } from "./config-io.ts";

/** How many complete past years the figures cover. */
export const CLIMATOLOGY_SPAN_YEARS = 10;

/** A season's figure aborts the build past this share of missing mornings. */
export const MAX_MISSING_SHARE = 0.2;

/** Archive fetch timeout — generous, this is a build step, not a request path. */
const ARCHIVE_TIMEOUT_MS = 30_000;

/** The scan span for one historical year, as concrete dates. */
export function scanSpanForYear(
  year: number,
  season: Season,
): { start: string; end: string } {
  const span = SEASON_SCAN_SPANS[season];
  return { start: `${String(year)}-${span.start}`, end: `${String(year)}-${span.end}` };
}

/** The past years to count: the CLIMATOLOGY_SPAN_YEARS before `nowYear`. */
export function yearsToCount(nowYear: number): number[] {
  const years: number[] = [];
  for (let year = nowYear - CLIMATOLOGY_SPAN_YEARS; year < nowYear; year += 1) {
    years.push(year);
  }
  return years;
}

/**
 * Scores one historical year's mornings for `season`'s scan span and returns
 * the window's dates with their crossing instants. Empty when no window
 * cleared the threshold that year (which would be astronomically alarming).
 */
export function windowCrossingsForYear(
  year: number,
  season: Season,
  crossingFor: ReturnType<typeof createCrossingSupplier>,
  notch: Parameters<typeof alignmentScore>[1],
): { date: string; crossingUtc: string | null }[] {
  const { start, end } = scanSpanForYear(year, season);
  const crossings = new Map<string, string | null>();
  const scored: ScoredDay[] = enumerateCalendarDates(start, end).map((date) => {
    const crossing = crossingFor(date, zonedMidnightUtc(date, LOS_ANGELES_TIME_ZONE));
    crossings.set(date, crossing?.crossingUtc ?? null);
    return { date, score: alignmentScore(crossing?.azimuthDeg ?? null, notch) };
  });
  const windows = deriveWindows(scored, WINDOW_SCORE_THRESHOLD);
  const window = windows.reduce(
    (best, candidate) => (candidate.dayCount > (best?.dayCount ?? 0) ? candidate : best),
    windows[0],
  );
  if (!window) return [];
  return enumerateCalendarDates(window.firstDate, window.lastDate).map((date) => ({
    date,
    crossingUtc: crossings.get(date) ?? null,
  }));
}

/** Each window morning's sightline clearness out of the archive forecast. */
export function morningsFromForecast(
  crossings: { date: string; crossingUtc: string | null }[],
  forecast: SightlineForecast,
): HistoricalMorning[] {
  return crossings.map(({ date, crossingUtc }) => {
    if (crossingUtc === null) return { date, clearnessPercent: null };
    const outlook = sightlineOutlook(forecast, Date.parse(crossingUtc));
    // Only the full three-point sightline counts: a partial archive would put
    // viewpoint-only mornings in the same denominator as sightline mornings.
    if (!outlook || outlook.coverage !== "full") return { date, clearnessPercent: null };
    return { date, clearnessPercent: outlook.clearnessPercent };
  });
}

/** Fetches (or replays from cache) one season-year's archive body. */
async function archiveBody(
  cacheDir: string,
  year: number,
  season: Season,
  startDate: string,
  endDate: string,
): Promise<unknown> {
  const cachePath = join(cacheDir, `${String(year)}-${season}.json`);
  if (existsSync(cachePath)) {
    return JSON.parse(readFileSync(cachePath, "utf8"));
  }
  const url = openMeteoArchiveUrl(startDate, endDate);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ARCHIVE_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(
        `archive responded ${String(response.status)} for ${String(year)} ${season} (${url})`,
      );
    }
    const body: unknown = await response.json();
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(cachePath, `${JSON.stringify(body)}\n`);
    return body;
  } finally {
    clearTimeout(timer);
  }
}

async function main(): Promise<void> {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const cacheDir = join(root, ".climatology-cache");
  const startedAt = Date.now();

  const notch = loadNotchSelection(root);
  const profile = readHorizonProfile(join(root, "data", "horizon.json"));
  const observer = readViewpoint(join(root, "config", "viewpoint.json"));
  const crossingFor = createCrossingSupplier(observer, profile);

  // Past years only, on the LA calendar like the almanac: the current year's
  // windows may not have happened yet, and a part-year sample would skew.
  const nowYear = Number(zonedDateString(new Date(), LOS_ANGELES_TIME_ZONE).slice(0, 4));
  const years = yearsToCount(nowYear);
  console.log(
    `notch ${notch.candidateId}; counting ${String(years[0])}–` +
      `${String(years[years.length - 1])} window mornings against the ERA5 archive...`,
  );

  const windowsBySeason: Record<Season, HistoricalWindow[]> = { spring: [], fall: [] };
  for (const year of years) {
    for (const season of SEASONS) {
      const crossings = windowCrossingsForYear(year, season, crossingFor, notch);
      if (crossings.length === 0) {
        console.error(
          `STOP CONDITION: no ${season} ${String(year)} alignment window found — ` +
            "the geometry that produces windows every year failed for a past one. " +
            "Nothing was written.",
        );
        process.exitCode = 1;
        return;
      }
      const first = crossings[0]!.date;
      const last = crossings[crossings.length - 1]!.date;
      const forecast = forecastFromBody(
        await archiveBody(cacheDir, year, season, first, last),
      );
      if (forecast.status !== "ok") {
        console.warn(
          `WARNING: ${String(year)} ${season} archive data ${forecast.status} — ` +
            "its mornings count as missing.",
        );
      }
      const mornings = morningsFromForecast(crossings, forecast);
      const missing = mornings.filter((m) => m.clearnessPercent === null).length;
      console.log(
        `  ${String(year)} ${season}: ${first}..${last}, ${String(mornings.length)} mornings` +
          (missing > 0 ? ` (${String(missing)} missing)` : ""),
      );
      windowsBySeason[season].push({ year, mornings });
    }
  }

  for (const season of SEASONS) {
    const mornings = windowsBySeason[season].flatMap((window) => window.mornings);
    const missing = mornings.filter((m) => m.clearnessPercent === null).length;
    if (missing / mornings.length > MAX_MISSING_SHARE) {
      console.error(
        `STOP CONDITION: ${String(missing)} of ${String(mornings.length)} ${season} ` +
          "mornings have no usable archive data — too thin to state a figure. " +
          "Nothing was written.",
      );
      process.exitCode = 1;
      return;
    }
  }

  const config = assembleClimatology(windowsBySeason, new Date());
  for (const season of SEASONS) {
    console.log(`${season}: ${config[season].copy}`);
  }
  const outputPath = join(root, "config", "climatology.json");
  writeFileSync(outputPath, `${JSON.stringify(config, null, 2)}\n`);
  console.log(
    `wrote config/climatology.json (${((Date.now() - startedAt) / 1000).toFixed(1)}s)`,
  );
}

const isMain =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  await main();
}
