/**
 * Alignment scoring and window derivation (R3, KTD6).
 *
 * Pure geometry only: every function takes explicit inputs and returns plain
 * data, so the build step, the tests, and any future retune share one
 * definition of "how good is this morning". Both the falloff shape and the 50
 * threshold are tunables to revisit during F3 once the measured notch width
 * fixes the real day-to-day falloff (AE2).
 */

/** A day scores as part of an alignment window at or above this score (KTD6). */
export const WINDOW_SCORE_THRESHOLD = 50;

/**
 * Below this notch width the best-plus-backup verdict degrades to a single
 * usable morning, because the sunrise drifts roughly 0.6°/day near the
 * equinoxes (plan Dependencies assumption). The build warns loudly.
 */
export const MINIMUM_NOTCH_WIDTH_DEG = 1.2;

/** A window with fewer mornings than this fails the build (plan U4). */
export const MINIMUM_WINDOW_MORNINGS = 2;

/** The selected notch's shoulders and deepest point, degrees true. */
export interface NotchGeometry {
  /** Left (northern) shoulder azimuth. */
  azimuthLeft: number;
  /** Right (southern) shoulder azimuth. */
  azimuthRight: number;
  /** Azimuth of the deepest point — the target the sun should emerge through. */
  azimuthCenter: number;
}

/** One scored morning, keyed by its America/Los_Angeles calendar date. */
export interface ScoredDay {
  /** YYYY-MM-DD, LA calendar. */
  date: string;
  score: number;
}

/** A contiguous run of mornings scoring at or above the window threshold. */
export interface AlignmentWindow {
  /** Stable id derived from the first morning: `w-YYYY-MM-DD`. */
  id: string;
  /** First morning of the run, YYYY-MM-DD. */
  firstDate: string;
  /** Last morning of the run, YYYY-MM-DD. */
  lastDate: string;
  /** Highest-scoring morning; the earliest one wins ties. */
  peakDate: string;
  /** Score on `peakDate`. */
  peakScore: number;
  /** Number of mornings in the run. */
  dayCount: number;
}

/**
 * Alignment score for a ridge-crossing azimuth, 0–100 (KTD6):
 * 0 when the crossing falls outside the notch or never happens, otherwise
 * `100 × (1 - |az* - azC| / (W/2))` with `W = azR - azL`.
 *
 * The result is clamped at 0 because the deepest point need not sit on the
 * midpoint of the shoulders — for a lopsided notch the raw formula would go
 * negative on the far side well before the shoulder.
 *
 * Exact: no rounding. Use `roundScore` when storing.
 */
export function alignmentScore(
  azimuthDeg: number | null,
  notch: NotchGeometry,
): number {
  if (azimuthDeg === null || !Number.isFinite(azimuthDeg)) return 0;
  const { azimuthLeft, azimuthRight, azimuthCenter } = notch;
  if (azimuthDeg < azimuthLeft || azimuthDeg > azimuthRight) return 0;
  const halfWidth = (azimuthRight - azimuthLeft) / 2;
  if (halfWidth <= 0) return 0;
  return Math.max(0, 100 * (1 - Math.abs(azimuthDeg - azimuthCenter) / halfWidth));
}

/** Score rounded to two decimals for storage in the almanac. */
export function roundScore(score: number): number {
  return Math.round(score * 100) / 100;
}

/** Stable window id derived from the window's first morning. */
export function windowIdFor(firstDate: string): string {
  return `w-${firstDate}`;
}

/**
 * Contiguous runs of mornings scoring at or above `threshold`.
 *
 * Contiguity is positional: `days` must be a complete, chronologically ordered
 * run of calendar dates with no gaps, which is how the almanac builds it.
 */
export function deriveWindows(
  days: readonly ScoredDay[],
  threshold: number = WINDOW_SCORE_THRESHOLD,
): AlignmentWindow[] {
  const windows: AlignmentWindow[] = [];
  let run: ScoredDay[] = [];

  const close = (): void => {
    if (run.length === 0) return;
    let peak = run[0]!;
    for (const day of run) {
      if (day.score > peak.score) peak = day;
    }
    const first = run[0]!;
    windows.push({
      id: windowIdFor(first.date),
      firstDate: first.date,
      lastDate: run[run.length - 1]!.date,
      peakDate: peak.date,
      peakScore: peak.score,
      dayCount: run.length,
    });
    run = [];
  };

  for (const day of days) {
    if (day.score >= threshold) {
      run.push(day);
    } else {
      close();
    }
  }
  close();
  return windows;
}

/** Windows too short to offer a backup morning (R6) — a build failure. */
export function findUndersizedWindows(
  windows: readonly AlignmentWindow[],
  minimumMornings: number = MINIMUM_WINDOW_MORNINGS,
): AlignmentWindow[] {
  return windows.filter((window) => window.dayCount < minimumMornings);
}

/** Verdict of the notch-width vs. sunrise-drift check. */
export interface NotchWidthCheck {
  widthDeg: number;
  maxDailyDriftDeg: number;
  minimumWidthDeg: number;
  /** Narrower than `minimumWidthDeg` — warn loudly. */
  narrow: boolean;
  /** Narrower than two days of observed drift — the window may hold one morning. */
  narrowerThanTwoDaysDrift: boolean;
  /** Human-readable line for the build log. */
  message: string;
}

/**
 * Compares the selected notch's width against the largest day-to-day drift of
 * the crossing azimuth observed near the windows (plan Dependencies
 * assumption). A notch narrower than the drift collapses a window to a single
 * usable morning and the best-plus-backup verdict (R6) degrades.
 */
export function checkNotchWidth(
  widthDeg: number,
  maxDailyDriftDeg: number,
  minimumWidthDeg: number = MINIMUM_NOTCH_WIDTH_DEG,
): NotchWidthCheck {
  const narrow = widthDeg < minimumWidthDeg;
  const narrowerThanTwoDaysDrift =
    maxDailyDriftDeg > 0 && widthDeg < 2 * maxDailyDriftDeg;
  const summary =
    `notch width ${widthDeg.toFixed(2)} deg vs max daily crossing drift ` +
    `${maxDailyDriftDeg.toFixed(3)} deg`;
  const message = narrow
    ? `${summary} — narrower than the ${minimumWidthDeg.toFixed(2)} deg minimum`
    : narrowerThanTwoDaysDrift
      ? `${summary} — under two days of drift`
      : summary;
  return {
    widthDeg,
    maxDailyDriftDeg,
    minimumWidthDeg,
    narrow,
    narrowerThanTwoDaysDrift,
    message,
  };
}

/**
 * Largest absolute change in crossing azimuth between consecutive entries.
 * Nulls (no crossing that day) break the comparison rather than counting as a
 * jump. Returns 0 when fewer than two comparable values exist.
 */
export function maxAdjacentAzimuthDrift(
  azimuths: readonly (number | null)[],
): number {
  let maximum = 0;
  for (let i = 1; i < azimuths.length; i += 1) {
    const previous = azimuths[i - 1];
    const current = azimuths[i];
    if (previous === null || current === null) continue;
    if (previous === undefined || current === undefined) continue;
    maximum = Math.max(maximum, Math.abs(current - previous));
  }
  return maximum;
}
