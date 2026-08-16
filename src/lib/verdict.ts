/**
 * The morning verdict: almanac × forecast, pure (R6, R7, KTD9).
 *
 * Everything here takes explicit inputs — `now`, the almanac, the already-
 * fetched forecast — and returns plain data. No clocks, no fetch: the Netlify
 * function (`netlify/functions/verdict.mts`) is a thin I/O shell around
 * `buildVerdict`, and the homepage unit builds against the response types
 * exported here.
 *
 * Semantics (KTD9): all date math anchors to America/Los_Angeles; a morning
 * belongs to its LA calendar date and drops from the verdict once its
 * ridge-crossing instant passes. In-window, the verdict covers the next few
 * remaining window mornings and names the best (alignment × clearness) plus a
 * backup. Outside a window it says when the next one opens and points to the
 * calendar feed — and when upcoming window mornings sit inside the 10-day
 * forecast horizon, it carries live outlooks for them too (seam rule).
 *
 * Beside the mornings a verdict names, every payload carries `horizonDays`:
 * one entry per remaining morning of the forecast horizon, window or not,
 * because the scene animates whichever date the viewer is looking at (R4).
 */

import {
  DAY_MS,
  LOS_ANGELES_TIME_ZONE,
  almanacDay,
  dateAtNoonUtc,
  enumerateCalendarDates,
  nextWindowAfter,
  shiftCalendarDate,
  windowContaining,
  zonedDateString,
  type Almanac,
  type AlmanacDay,
  type AlmanacWindow,
} from "./almanac.ts";
import {
  sightlineOutlook,
  type ForecastStatus,
  type MorningOutlook,
  type SightlineForecast,
} from "./weather.ts";

export type { MorningOutlook } from "./weather.ts";

/** Mornings whose crossing sits within this many days can get a live outlook. */
export const FORECAST_HORIZON_DAYS = 10;

/** How many coming mornings a verdict covers at most (R6: "the next few"). */
export const MAX_VERDICT_MORNINGS = 5;

/**
 * Clearness assumed when a morning has no outlook (beyond the horizon or the
 * provider is down), so ranking degrades to alignment order instead of
 * guessing weather.
 */
export const NEUTRAL_CLEARNESS_PERCENT = 50;

/** Where the subscribable feed lives (R7 pointer). */
export const CALENDAR_FEED_PATH = "/calendar.ics";

/** R6: predictions cover the shared distant horizon, not each viewer's block. */
export const UNOBSTRUCTED_VIEW_CAVEAT =
  "Predictions cover the shared distant horizon; every viewer still needs their own unobstructed line of sight due east.";

export type VerdictState = "in-window" | "next-window" | "no-window";

/** KTD9 wording flag: score-0 mornings only "clear the ridge". */
export type TimeLabel = "in-the-notch" | "clears-the-ridge";

export type WeatherStatus = ForecastStatus;

export type Recommendation = "go-look" | "maybe" | "poor" | "unknown";

export interface VerdictWindow {
  id: string;
  firstDate: string;
  lastDate: string;
  peakDate: string;
  peakScore: number;
  dayCount: number;
}

export interface VerdictMorning {
  /** LA calendar date, YYYY-MM-DD. */
  date: string;
  /** Ridge-crossing instant, ISO 8601 UTC (the published time, R6). */
  crossingUtc: string | null;
  /** The same instant as LA wall-clock copy, e.g. "6:53 AM". */
  crossingLocalTime: string | null;
  crossingAzimuthDeg: number | null;
  /** Alignment score 0–100. */
  score: number;
  /** Wording flag for the published time (KTD9). */
  timeLabel: TimeLabel;
  /** True when the crossing sits beyond the forecast horizon (climatology). */
  beyondForecast: boolean;
  /** Live visibility outlook; null when beyond the horizon or unavailable. */
  outlook: MorningOutlook | null;
}

export interface VerdictPayload {
  generatedAt: string;
  timeZone: string;
  /** The LA calendar date the verdict was computed for. */
  today: string;
  state: VerdictState;
  /** The active window (in-window) or the next one (next-window), else null. */
  window: VerdictWindow | null;
  /** Coming mornings, chronological. Empty outside the seam. */
  mornings: VerdictMorning[];
  /**
   * Every remaining morning of the forecast horizon, chronological, window or
   * not — what the scene animates the sky from on any date the viewer scrubs
   * to (R4). Optional so a payload cached before this field existed still
   * types (KTD7).
   */
  horizonDays?: VerdictMorning[];
  /** Best coming morning by alignment × clearness, or null. */
  bestDate: string | null;
  /** The stated fallback morning, or null. */
  backupDate: string | null;
  /** Best morning's outlook tier; "unknown" without a live outlook. */
  recommendation: Recommendation | null;
  /** Plain-language lead line (R6/R7). */
  headline: string;
  /** Always present (R6). */
  caveat: string;
  weatherStatus: WeatherStatus;
  forecastHorizonDays: number;
  calendarFeedPath: string;
}

export interface VerdictInput {
  now: Date;
  almanac: Almanac;
  forecast: SightlineForecast;
  /**
   * The morning selection for `now`, when the caller already computed it.
   * Used verbatim; omitting it selects afresh.
   */
  selection?: Selection;
}

/** KTD9: reserve "in the notch" phrasing for scoring days. */
export function timeLabelForScore(score: number): TimeLabel {
  return score > 0 ? "in-the-notch" : "clears-the-ridge";
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Strict R15 date validation: exactly YYYY-MM-DD, a real calendar date, within
 * the almanac's covered years. Returns the canonical value (the cache key) or
 * null. Never echo the raw input anywhere on the null path.
 */
export function canonicalDateParam(
  raw: string,
  almanac: Pick<Almanac, "startYear" | "endYear">,
): string | null {
  const match = ISO_DATE_PATTERN.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const roundTrip = new Date(Date.UTC(year, month - 1, day));
  if (
    roundTrip.getUTCFullYear() !== year ||
    roundTrip.getUTCMonth() !== month - 1 ||
    roundTrip.getUTCDate() !== day
  ) {
    return null;
  }
  if (year < almanac.startYear || year > almanac.endYear) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function crossingMs(day: AlmanacDay): number | null {
  return day.crossingUtc === null ? null : Date.parse(day.crossingUtc);
}

/** A morning stays in the verdict until its crossing instant passes (KTD9). */
function isRemaining(day: AlmanacDay, nowMs: number, today: string): boolean {
  const crossing = crossingMs(day);
  return crossing === null ? day.date > today : crossing > nowMs;
}

function isWithinHorizon(day: AlmanacDay, nowMs: number): boolean {
  const crossing = crossingMs(day);
  return (
    crossing !== null && crossing <= nowMs + FORECAST_HORIZON_DAYS * DAY_MS
  );
}

/** Every almanac morning from `first` to `last` inclusive; gaps are skipped. */
function daysBetween(almanac: Almanac, first: string, last: string): AlmanacDay[] {
  const days: AlmanacDay[] = [];
  for (const date of enumerateCalendarDates(first, last)) {
    const day = almanacDay(almanac, date);
    if (day) days.push(day);
  }
  return days;
}

/**
 * The mornings the payload carries an outlook for regardless of any window
 * (R4): today through the last day of the forecast horizon, kept to the ones
 * the almanac covers whose published crossing still lies ahead of `now`.
 */
function horizonDays(
  almanac: Almanac,
  nowMs: number,
  today: string,
): AlmanacDay[] {
  const lastDate = shiftCalendarDate(today, FORECAST_HORIZON_DAYS - 1);
  return daysBetween(almanac, today, lastDate).filter((day) => {
    const crossing = crossingMs(day);
    return crossing !== null && crossing > nowMs;
  });
}

function windowDays(almanac: Almanac, window: AlmanacWindow): AlmanacDay[] {
  return daysBetween(almanac, window.firstDate, window.lastDate);
}

/** Which mornings a verdict at `now` covers, and under which state. */
export interface Selection {
  state: VerdictState;
  window: AlmanacWindow | null;
  mornings: AlmanacDay[];
}

/**
 * The morning selection for `now`. Exported so a caller that needs both
 * `needsForecast` and `buildVerdict` — the function shell does — can run this
 * once per request and hand the result to both instead of repeating it.
 */
export function selectMornings(almanac: Almanac, now: Date): Selection {
  const today = zonedDateString(now, almanac.timeZone);
  const nowMs = now.getTime();

  const active = windowContaining(almanac, today);
  if (active) {
    const mornings = windowDays(almanac, active)
      .filter((day) => isRemaining(day, nowMs, today))
      .slice(0, MAX_VERDICT_MORNINGS);
    if (mornings.length > 0) {
      return { state: "in-window", window: active, mornings };
    }
  }

  const next = nextWindowAfter(almanac, today);
  if (!next) return { state: "no-window", window: null, mornings: [] };

  // Seam rule (KTD9): carry live outlooks once window mornings enter the
  // forecast horizon; before that, next-window copy alone suffices.
  const candidates = windowDays(almanac, next).slice(0, MAX_VERDICT_MORNINGS);
  const seamOpen = candidates.some((day) => isWithinHorizon(day, nowMs));
  return { state: "next-window", window: next, mornings: seamOpen ? candidates : [] };
}

/**
 * Whether a verdict computed at `now` would consult the forecast at all — lets
 * the function shell skip the upstream call when no morning it covers could use
 * one. Since every horizon morning now carries an outlook (R4), that only
 * happens past the end of the almanac. Pass `selection` when the caller has
 * already run `selectMornings` for this instant; omitting it selects afresh.
 */
export function needsForecast(
  almanac: Almanac,
  now: Date,
  selection: Selection = selectMornings(almanac, now),
): boolean {
  const nowMs = now.getTime();
  return (
    selection.mornings.some((day) => isWithinHorizon(day, nowMs)) ||
    horizonDays(almanac, nowMs, zonedDateString(now, almanac.timeZone)).some(
      (day) => isWithinHorizon(day, nowMs),
    )
  );
}

function laTime(instantMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(instantMs));
}

/**
 * "Monday, September 14" for a YYYY-MM-DD date. Falls back to the raw string
 * if it will not parse or the zone is rejected — the verdict itself only ever
 * passes trusted almanac dates, but the homepage panel renders this from a
 * fetched payload.
 */
export function laDateLabel(date: string, timeZone: string): string {
  const instant = dateAtNoonUtc(date);
  if (!Number.isFinite(instant.getTime())) return date;
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(instant);
  } catch {
    return date;
  }
}

function toVerdictMorning(
  day: AlmanacDay,
  nowMs: number,
  forecast: SightlineForecast,
  timeZone: string,
): VerdictMorning {
  const crossing = crossingMs(day);
  const withinHorizon = isWithinHorizon(day, nowMs);
  const outlook =
    withinHorizon && crossing !== null
      ? sightlineOutlook(forecast, crossing)
      : null;
  return {
    date: day.date,
    crossingUtc: day.crossingUtc,
    crossingLocalTime: crossing === null ? null : laTime(crossing, timeZone),
    crossingAzimuthDeg: day.crossingAzimuthDeg,
    score: day.score,
    timeLabel: timeLabelForScore(day.score),
    beyondForecast: !withinHorizon,
    outlook,
  };
}

/** Alignment × clearness; unknown clearness counts as neutral. */
function rankValue(morning: VerdictMorning): number {
  const clearness = morning.outlook?.clearnessPercent ?? NEUTRAL_CLEARNESS_PERCENT;
  return morning.score * (clearness / 100);
}

function rankMornings(mornings: readonly VerdictMorning[]): VerdictMorning[] {
  return [...mornings].sort((a, b) => {
    const difference = rankValue(b) - rankValue(a);
    if (difference !== 0) return difference;
    return a.date < b.date ? -1 : 1;
  });
}

function recommendationFor(best: VerdictMorning | undefined): Recommendation | null {
  if (!best) return null;
  if (!best.outlook) return "unknown";
  switch (best.outlook.tier) {
    case "clear-go":
      return "go-look";
    case "maybe":
      return "maybe";
    case "poor":
      return "poor";
  }
}

function crossingPhrase(morning: VerdictMorning, timeZone: string): string {
  const time = morning.crossingLocalTime ?? "sunrise";
  const label = laDateLabel(morning.date, timeZone);
  return morning.timeLabel === "in-the-notch"
    ? `the sun rises in the notch at ${time} on ${label}`
    : `the sun clears the ridge at ${time} on ${label}`;
}

function inWindowHeadline(
  best: VerdictMorning,
  backup: VerdictMorning | undefined,
  recommendation: Recommendation,
  timeZone: string,
): string {
  const phrase = crossingPhrase(best, timeZone);
  let lead: string;
  switch (recommendation) {
    case "go-look":
      lead = `Go look: ${phrase}, and the forecast looks clear.`;
      break;
    case "maybe":
      lead = `Maybe: ${phrase}, but clouds could get in the way.`;
      break;
    case "poor":
      lead = `Long shot: ${phrase}, though the forecast looks cloudy.`;
      break;
    case "unknown":
      lead = `Best alignment: ${phrase}; the visibility outlook is unavailable.`;
      break;
  }
  if (!backup) return lead;
  const backupTime = backup.crossingLocalTime ?? "sunrise";
  return `${lead} Backup: ${laDateLabel(backup.date, timeZone)} at ${backupTime}.`;
}

function nextWindowHeadline(window: AlmanacWindow, timeZone: string): string {
  return (
    `The next alignment window opens ${laDateLabel(window.firstDate, timeZone)} ` +
    `and runs through ${laDateLabel(window.lastDate, timeZone)}. ` +
    `Subscribe to the calendar feed to catch it.`
  );
}

function toVerdictWindow(window: AlmanacWindow): VerdictWindow {
  return {
    id: window.id,
    firstDate: window.firstDate,
    lastDate: window.lastDate,
    peakDate: window.peakDate,
    peakScore: window.peakScore,
    dayCount: window.dayCount,
  };
}

/** The whole verdict, pure: almanac + forecast + an explicit `now`. */
export function buildVerdict(input: VerdictInput): VerdictPayload {
  const { now, almanac, forecast } = input;
  const timeZone = almanac.timeZone || LOS_ANGELES_TIME_ZONE;
  const today = zonedDateString(now, timeZone);
  const nowMs = now.getTime();

  const selection = input.selection ?? selectMornings(almanac, now);
  const mornings = selection.mornings.map((day) =>
    toVerdictMorning(day, nowMs, forecast, timeZone),
  );
  // In-window mornings are horizon mornings too, and both lists are built from
  // the same three inputs: derive each shared date once and carry it twice.
  const byDate = new Map(mornings.map((morning) => [morning.date, morning]));

  let bestDate: string | null = null;
  let backupDate: string | null = null;
  let recommendation: Recommendation | null = null;
  let headline: string;

  if (selection.state === "in-window") {
    const ranked = rankMornings(mornings);
    const best = ranked[0];
    const backup = ranked[1];
    bestDate = best?.date ?? null;
    backupDate = backup?.date ?? null;
    recommendation = recommendationFor(best);
    headline = best
      ? inWindowHeadline(best, backup, recommendation ?? "unknown", timeZone)
      : "No mornings remain in this window.";
  } else if (selection.state === "next-window" && selection.window) {
    headline = nextWindowHeadline(selection.window, timeZone);
  } else {
    headline = "No upcoming alignment window falls within the almanac's span.";
  }

  return {
    generatedAt: now.toISOString(),
    timeZone,
    today,
    state: selection.state,
    window: selection.window ? toVerdictWindow(selection.window) : null,
    mornings,
    horizonDays: horizonDays(almanac, nowMs, today).map(
      (day) =>
        byDate.get(day.date) ?? toVerdictMorning(day, nowMs, forecast, timeZone),
    ),
    bestDate,
    backupDate,
    recommendation,
    headline,
    caveat: UNOBSTRUCTED_VIEW_CAVEAT,
    weatherStatus: forecast.status,
    forecastHorizonDays: FORECAST_HORIZON_DAYS,
    calendarFeedPath: CALENDAR_FEED_PATH,
  };
}
