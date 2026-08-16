/**
 * The almanac data contract (KTD4).
 *
 * `scripts/build-almanac.ts` derives one entry per America/Los_Angeles calendar
 * day, from the build year through build year + 4, and writes the result to
 * `data/almanac.json` before the bundle and the Netlify functions are built.
 * The silhouette view, the verdict function, and the calendar feed all read
 * that same file through these types — it is the only place the ridge-crossing
 * times and alignment scores are computed, so nothing downstream needs the
 * astronomy or the terrain profile at runtime (R9, R14).
 *
 * Everything here is pure. `buildAlmanac` takes the per-day crossing as a
 * supplier function, so tests drive it with synthetic geometry and the build
 * script wires in the real astronomy.
 */

import {
  WINDOW_SCORE_THRESHOLD,
  alignmentScore,
  deriveWindows,
  maxAdjacentAzimuthDrift,
  roundScore,
  type AlignmentWindow,
  type NotchGeometry,
  type ScoredDay,
} from "./scoring.ts";

export type { AlignmentWindow, NotchGeometry } from "./scoring.ts";

/** Every date in the almanac is a calendar day in this zone (KTD9). */
export const LOS_ANGELES_TIME_ZONE = "America/Los_Angeles";

/** Milliseconds in a calendar day, for the UTC date arithmetic below. */
export const DAY_MS = 86_400_000;

/**
 * A YYYY-MM-DD date as the instant of noon UTC on it. Noon rather than midnight
 * so that formatting the result in any American zone still lands on `date` —
 * midnight UTC would shift back a day west of Greenwich.
 */
export function dateAtNoonUtc(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

/** A window as stored in the almanac. */
export type AlmanacWindow = AlignmentWindow;

/** The notch the almanac was built against (KTD13). */
export interface AlmanacNotch extends NotchGeometry {
  /** Candidate id from data/candidates.json, e.g. "notch-091". */
  candidateId: string;
  /** `azimuthRight - azimuthLeft`, degrees. */
  widthDeg: number;
  /** False until the owner validates the geometry on site (F3). */
  validated: boolean;
}

/** One morning. */
export interface AlmanacDay {
  /** YYYY-MM-DD, America/Los_Angeles calendar. */
  date: string;
  /**
   * Instant the sun's upper limb clears the ridge, ISO 8601 UTC. Null only if
   * the crossing could not be computed for that morning.
   */
  crossingUtc: string | null;
  /** True azimuth of the sun at the crossing, degrees. Null with `crossingUtc`. */
  crossingAzimuthDeg: number | null;
  /** Alignment score 0–100 (KTD6), rounded to two decimals. */
  score: number;
  /** Id of the alignment window this morning belongs to, or null. */
  windowId: string | null;
}

/** The whole file: `data/almanac.json`. */
export interface Almanac {
  /** Build instant, ISO 8601 UTC. */
  generatedAt: string;
  /** First calendar year covered (the build year). */
  startYear: number;
  /** Last calendar year covered (build year + 4). */
  endYear: number;
  /** First date covered, YYYY-MM-DD. */
  startDate: string;
  /** Last date covered, YYYY-MM-DD. */
  endDate: string;
  /** IANA zone the dates belong to. */
  timeZone: string;
  /** The notch these scores were computed against. */
  notch: AlmanacNotch;
  /** Minimum score for a morning to belong to a window (KTD6). */
  windowThreshold: number;
  /** Alignment windows, chronological. */
  windows: AlmanacWindow[];
  /** One entry per calendar day, chronological, no gaps. */
  days: AlmanacDay[];
}

/** What the crossing computation returns for one morning. */
export interface DayCrossing {
  /** Crossing instant, ISO 8601 UTC. */
  crossingUtc: string;
  /** True azimuth of the sun at the crossing, degrees. */
  azimuthDeg: number;
}

/**
 * Supplies the ridge crossing for one morning. Returns null when the sun never
 * clears the ridge (or the search fails) — the day still gets an entry.
 *
 * @param date LA calendar date, YYYY-MM-DD.
 * @param searchStartUtc That date's local midnight, as a UTC instant.
 */
export type CrossingSupplier = (
  date: string,
  searchStartUtc: Date,
) => DayCrossing | null;

export interface BuildAlmanacOptions {
  /** First calendar year to cover. */
  startYear: number;
  /** Last calendar year to cover, inclusive. */
  endYear: number;
  notch: AlmanacNotch;
  crossingFor: CrossingSupplier;
  /** Build instant, passed explicitly so the assembly stays pure. */
  generatedAt: Date;
  /** Defaults to America/Los_Angeles. */
  timeZone?: string;
  /** Defaults to the KTD6 threshold of 50. */
  threshold?: number;
}

/** Every date from `startDate` to `endDate` inclusive, YYYY-MM-DD. */
export function enumerateCalendarDates(
  startDate: string,
  endDate: string,
): string[] {
  const dates: string[] = [];
  const last = Date.parse(`${endDate}T00:00:00Z`);
  for (
    let cursor = Date.parse(`${startDate}T00:00:00Z`);
    cursor <= last;
    cursor += DAY_MS
  ) {
    dates.push(new Date(cursor).toISOString().slice(0, 10));
  }
  return dates;
}

/**
 * `date` moved `days` calendar days, YYYY-MM-DD. Pure UTC arithmetic, which is
 * what makes it safe for calendar dates: they carry no zone of their own, so
 * shifting them must never consult one.
 */
export function shiftCalendarDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/**
 * Formatters are expensive to construct and are keyed only by time zone here,
 * so they are built once. `zonedMidnightUtc` alone would otherwise build two
 * per call, on the client's date-scrub path.
 */
const zonePartsFormatters = new Map<string, Intl.DateTimeFormat>();

function zonePartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = zonePartsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    zonePartsFormatters.set(timeZone, formatter);
  }
  return formatter;
}

function zoneParts(
  instant: Date,
  timeZone: string,
): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const parts = zonePartsFormatter(timeZone).formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((candidate) => candidate.type === type);
    if (!part) throw new Error(`time zone ${timeZone} produced no ${type} part`);
    return Number(part.value);
  };
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

/** Offset of `timeZone` from UTC at `instant`, milliseconds (east positive). */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const { year, month, day, hour, minute, second } = zoneParts(instant, timeZone);
  return Date.UTC(year, month - 1, day, hour, minute, second) - instant.getTime();
}

/**
 * The UTC instant of local midnight on `date` in `timeZone`. Two passes so the
 * offset is evaluated at the answer rather than at the UTC-midnight guess,
 * which is what makes DST-transition days come out right.
 */
export function zonedMidnightUtc(
  date: string,
  timeZone: string = LOS_ANGELES_TIME_ZONE,
): Date {
  const wallClock = Date.parse(`${date}T00:00:00Z`);
  let instant = wallClock - zoneOffsetMs(new Date(wallClock), timeZone);
  instant = wallClock - zoneOffsetMs(new Date(instant), timeZone);
  return new Date(instant);
}

/** The calendar date `instant` falls on in `timeZone`, YYYY-MM-DD. */
export function zonedDateString(
  instant: Date,
  timeZone: string = LOS_ANGELES_TIME_ZONE,
): string {
  const { year, month, day } = zoneParts(instant, timeZone);
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}`;
}

const crossingTimeFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * The published ridge-crossing instant on the local wall clock, e.g.
 * "7:07 AM PDT". Shared by the silhouette caption and the calendar feed so the
 * two never disagree about how a crossing time reads.
 */
export function formatCrossingTime(
  crossingUtc: string,
  timeZone: string = LOS_ANGELES_TIME_ZONE,
): string {
  let formatter = crossingTimeFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    });
    crossingTimeFormatters.set(timeZone, formatter);
  }
  return formatter.format(new Date(crossingUtc));
}

/**
 * Assembles the almanac: one scored entry per calendar day across the span,
 * then the alignment windows those scores produce, with each window's mornings
 * stamped with its id.
 */
export function buildAlmanac(options: BuildAlmanacOptions): Almanac {
  const {
    startYear,
    endYear,
    notch,
    crossingFor,
    generatedAt,
    timeZone = LOS_ANGELES_TIME_ZONE,
    threshold = WINDOW_SCORE_THRESHOLD,
  } = options;

  const startDate = `${startYear}-01-01`;
  const endDate = `${endYear}-12-31`;

  const days: AlmanacDay[] = enumerateCalendarDates(startDate, endDate).map(
    (date) => {
      const crossing = crossingFor(date, zonedMidnightUtc(date, timeZone));
      return {
        date,
        crossingUtc: crossing?.crossingUtc ?? null,
        crossingAzimuthDeg: crossing?.azimuthDeg ?? null,
        score: roundScore(alignmentScore(crossing?.azimuthDeg ?? null, notch)),
        windowId: null,
      };
    },
  );

  const scored: ScoredDay[] = days.map(({ date, score }) => ({ date, score }));
  const windows = deriveWindows(scored, threshold);

  const windowIdByDate = new Map<string, string>();
  for (const window of windows) {
    for (const date of enumerateCalendarDates(window.firstDate, window.lastDate)) {
      windowIdByDate.set(date, window.id);
    }
  }
  for (const day of days) {
    day.windowId = windowIdByDate.get(day.date) ?? null;
  }

  return {
    generatedAt: generatedAt.toISOString(),
    startYear,
    endYear,
    startDate,
    endDate,
    timeZone,
    notch,
    windowThreshold: threshold,
    windows,
    days,
  };
}

/** The entry for `date`, or undefined if it falls outside the span. */
export function almanacDay(almanac: Almanac, date: string): AlmanacDay | undefined {
  return almanac.days.find((day) => day.date === date);
}

/** The window with this id, or undefined. */
export function windowById(
  almanac: Almanac,
  id: string,
): AlmanacWindow | undefined {
  return almanac.windows.find((window) => window.id === id);
}

/** The window `date` falls inside, or undefined. */
export function windowContaining(
  almanac: Almanac,
  date: string,
): AlmanacWindow | undefined {
  return almanac.windows.find(
    (window) => window.firstDate <= date && date <= window.lastDate,
  );
}

/** The first window starting strictly after `date`, or undefined. */
export function nextWindowAfter(
  almanac: Almanac,
  date: string,
): AlmanacWindow | undefined {
  return almanac.windows.find((window) => window.firstDate > date);
}

/**
 * The window to talk about on `date`: the one in progress if there is one,
 * otherwise the next one to come (R7).
 */
export function upcomingWindow(
  almanac: Almanac,
  date: string,
): AlmanacWindow | undefined {
  return windowContaining(almanac, date) ?? nextWindowAfter(almanac, date);
}

/**
 * Largest day-to-day change in crossing azimuth on and around the windows —
 * the number the notch width has to beat (plan Dependencies assumption).
 * Days outside the padded neighborhoods are excluded rather than compared, so
 * a jump across a six-month gap never counts. Falls back to the whole span
 * when no windows exist.
 */
export function maxDailyDriftNearWindows(
  almanac: Almanac,
  paddingDays = 3,
): number {
  if (almanac.windows.length === 0) {
    return maxAdjacentAzimuthDrift(almanac.days.map((day) => day.crossingAzimuthDeg));
  }
  const near = new Set<string>();
  for (const window of almanac.windows) {
    for (const date of enumerateCalendarDates(
      shiftCalendarDate(window.firstDate, -paddingDays),
      shiftCalendarDate(window.lastDate, paddingDays),
    )) {
      near.add(date);
    }
  }
  return maxAdjacentAzimuthDrift(
    almanac.days.map((day) => (near.has(day.date) ? day.crossingAzimuthDeg : null)),
  );
}
