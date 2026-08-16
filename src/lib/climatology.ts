/**
 * Climatology (R5, KTD13): what past window mornings actually looked like.
 *
 * `scripts/build-climatology.ts` replays the last ten years of alignment
 * windows against the Open-Meteo ERA5 archive — same sightline points, same
 * worst-point obscuration math, same tiers as the live verdict — and writes
 * the result to `config/climatology.json` through `assembleClimatology`.
 * The homepage renders it for window mornings beyond the forecast horizon,
 * always labeled climatology, never forecast.
 *
 * Everything here is pure; the script owns the I/O. The one honesty rule the
 * types encode: a `copy` string starting with `PLACEHOLDER` renders as a
 * visible placeholder marker, never as a figure (the shipped default until the
 * build has run).
 */

import { tierForClearness, type OutlookTier } from "./weather.ts";

/** Climatology copy starting with this prefix renders as a placeholder (R5). */
export const CLIMATOLOGY_PLACEHOLDER_PREFIX = "PLACEHOLDER";

/** The two window kinds the almanac produces: March and September runs. */
export type Season = "spring" | "fall";

export const SEASONS: readonly Season[] = ["spring", "fall"];

/** First-half dates belong to the spring window kind, second-half to fall. */
export function seasonForDate(date: string): Season {
  const month = Number(date.slice(5, 7));
  return month >= 1 && month <= 6 ? "spring" : "fall";
}

/** How each season's windows read in copy ("… window mornings here …"). */
export const SEASON_LABELS: Record<Season, string> = {
  spring: "Late-March",
  fall: "Mid-September",
};

/**
 * Month-day spans the climatology build scores per historical year to find
 * that year's window. Generous on purpose: the windows sit near Mar 10–30 and
 * Sep 12–Oct 2 and drift by at most a day or two across years, so a scan that
 * misses a window morning is a bug, not a tuning knob.
 */
export const SEASON_SCAN_SPANS: Record<Season, { start: string; end: string }> = {
  spring: { start: "02-25", end: "04-15" },
  fall: { start: "08-28", end: "10-20" },
};

/** The counted outcome of one historical window morning. */
export interface ClimatologyStats {
  /** Mornings at the live verdict's "clear — go look" tier (clearness ≥ 70). */
  clearMornings: number;
  /** Mornings at the "could go either way" tier. */
  maybeMornings: number;
  /** Mornings at the "likely clouded" tier. */
  poorMornings: number;
  /** Window mornings the archive had valid data for (the shares' denominator). */
  countedMornings: number;
  /** Window mornings dropped for missing or invalid archive data. */
  missingMornings: number;
  /** `clearMornings / countedMornings`, rounded to four decimals. */
  clearShare: number;
  /** First and last calendar year counted, inclusive. */
  yearsFrom: number;
  yearsTo: number;
}

/**
 * The decorative field of mornings: one row per year, one character per
 * window morning, chronological. `c` clear-go, `m` maybe, `p` poor, `.` no
 * usable archive data. Rows may differ in length — windows do.
 */
export interface ClimatologyMatrix {
  years: number[];
  tiers: string[];
}

export interface ClimatologyEntry {
  copy: string;
  stats?: ClimatologyStats;
  matrix?: ClimatologyMatrix;
}

/** Shape of `config/climatology.json` (KTD13). */
export interface ClimatologyConfig {
  _note?: string;
  generatedAt?: string;
  source?: string;
  spring: ClimatologyEntry;
  fall: ClimatologyEntry;
}

/** One historical window morning, as the build scored it. */
export interface HistoricalMorning {
  /** YYYY-MM-DD. */
  date: string;
  /** Sightline clearness at the crossing, or null for no usable data. */
  clearnessPercent: number | null;
}

/** One historical year's window mornings for a season, chronological. */
export interface HistoricalWindow {
  year: number;
  mornings: HistoricalMorning[];
}

/** The matrix character for one morning. */
export function tierCode(clearnessPercent: number | null): string {
  if (clearnessPercent === null) return ".";
  const codes: Record<OutlookTier, string> = { "clear-go": "c", maybe: "m", poor: "p" };
  return codes[tierForClearness(clearnessPercent)];
}

const NUMBER_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
] as const;

/**
 * A share as neighbors say it: "about one in four", "about one in eighteen".
 * The best fraction with a nameable denominator wins only when it is close in
 * BOTH senses — within five points absolute and within 15% of the share
 * itself, so a rare 5% never rounds up to "one in ten". Anything the words
 * cannot say honestly falls back to a percentage.
 */
export function sharePhrase(share: number): string {
  let best = { n: 1, d: 2, error: Number.POSITIVE_INFINITY };
  for (let d = 2; d <= 20; d += 1) {
    for (let n = 1; n < d; n += 1) {
      const error = Math.abs(share - n / d);
      // Strict improvement only, so ties keep the smaller denominator.
      if (error < best.error - 1e-9) best = { n, d, error };
    }
  }
  if (best.error > 0.05 || (share > 0 && best.error / share > 0.15)) {
    return `about ${String(Math.round(share * 100))}% of the time`;
  }
  return `about ${NUMBER_WORDS[best.n] ?? String(best.n)} in ${NUMBER_WORDS[best.d] ?? String(best.d)}`;
}

/** The compact grid-cell line, e.g. "historically clear about one in four". */
export function climatologyShortLine(stats: ClimatologyStats): string {
  return `historically clear ${sharePhrase(stats.clearShare)}`;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * Counts one season's historical windows into stats, a matrix, and the copy
 * sentence the homepage shows. Throws when no morning had usable data — the
 * build must fail loudly rather than write a figure computed from nothing.
 */
export function assembleSeason(
  season: Season,
  windows: HistoricalWindow[],
): ClimatologyEntry {
  const years = windows.map((window) => window.year);
  const yearsFrom = Math.min(...years);
  const yearsTo = Math.max(...years);

  let clear = 0;
  let maybe = 0;
  let poor = 0;
  let missing = 0;
  const tiers: string[] = [];
  for (const window of windows) {
    let row = "";
    for (const morning of window.mornings) {
      const code = tierCode(morning.clearnessPercent);
      row += code;
      if (code === "c") clear += 1;
      else if (code === "m") maybe += 1;
      else if (code === "p") poor += 1;
      else missing += 1;
    }
    tiers.push(row);
  }

  const counted = clear + maybe + poor;
  if (counted === 0) {
    throw new Error(
      `climatology: no ${season} morning had usable archive data — refusing to write a figure`,
    );
  }
  const clearShare = round4(clear / counted);

  const copy =
    `${SEASON_LABELS[season]} window mornings here have been clear ` +
    `${sharePhrase(clearShare)} — ${String(clear)} of ${String(counted)} mornings, ` +
    `${String(yearsFrom)}–${String(yearsTo)}` +
    (maybe > 0
      ? `; another ${String(maybe)} could have gone either way.`
      : ".");

  return {
    copy,
    stats: {
      clearMornings: clear,
      maybeMornings: maybe,
      poorMornings: poor,
      countedMornings: counted,
      missingMornings: missing,
      clearShare,
      yearsFrom,
      yearsTo,
    },
    matrix: { years, tiers },
  };
}

/** The whole `config/climatology.json` document, ready to serialize. */
export function assembleClimatology(
  windowsBySeason: Record<Season, HistoricalWindow[]>,
  generatedAt: Date,
): ClimatologyConfig {
  return {
    _note:
      "Generated by `npm run climatology` (R5, KTD13) from the Open-Meteo ERA5 " +
      "archive: each past year's alignment-window mornings, scored with the same " +
      "sightline points, obscuration math, and tiers as the live verdict. " +
      "'clear' means the clear-go tier (clearness >= 70). Rendered for window " +
      "mornings beyond the 10-day forecast, always labeled climatology. A copy " +
      "string starting with 'PLACEHOLDER' renders as a visible placeholder " +
      "marker instead — never a fabricated figure. Rerun the script to refresh; " +
      "hand-edit copy freely, but never invent numbers.",
    generatedAt: generatedAt.toISOString(),
    source: "open-meteo.com ERA5 archive (keyless)",
    spring: assembleSeason("spring", windowsBySeason.spring),
    fall: assembleSeason("fall", windowsBySeason.fall),
  };
}
