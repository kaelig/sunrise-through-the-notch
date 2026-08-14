/**
 * Pure astronomy core for "Sunrise Through the Notch" (R6, R12).
 *
 * Thin, typed wrappers over astronomy-engine plus the ridge-crossing search.
 * Every function takes explicit times, observer locations, and horizon
 * profiles — no Date.now(), no globals, no module state — so results are
 * reproducible and checkable against independently published values.
 */

import {
  Body,
  Equator,
  Horizon,
  MakeTime,
  Observer,
  Search,
  SearchAltitude,
  SearchRiseSet,
} from "astronomy-engine";

import { type HorizonProfile, horizonElevationAt } from "./horizon.ts";

/**
 * Mean solar semidiameter, degrees. Added to the disc-center apparent
 * altitude to model the sun's upper limb (R6: the published time is the
 * moment the UPPER limb clears the ridge line).
 */
export const SOLAR_SEMIDIAMETER_DEG = 0.267;

/** Sun-center altitude defining nautical dawn, degrees (unrefracted). */
export const NAUTICAL_DAWN_ALTITUDE_DEG = -12;

/** Geographic viewpoint: degrees north / degrees east / meters above MSL. */
export interface ObserverLocation {
  latitude: number;
  longitude: number;
  elevationMeters: number;
}

/**
 * "normal": apparent altitude, refraction-corrected per Meeus (what an
 * observer sees). "none": airless geometric altitude (what almanac
 * computed-altitude tables such as USNO celnav `hc` publish).
 */
export type RefractionOption = "normal" | "none";

/** Sun direction: true azimuth and disc-center altitude, degrees. */
export interface SunPositionResult {
  azimuthDeg: number;
  altitudeDeg: number;
}

export interface SunPathSample {
  /** Sample instant, UTC. */
  time: Date;
  /** True azimuth of the sun's center, degrees. */
  azimuthDeg: number;
  /** Apparent (refracted) altitude of the sun's center, degrees. */
  altitudeDeg: number;
}

export interface SunPathOptions {
  /** Sampling cadence in minutes (default 5). */
  stepMinutes?: number;
  /** Minutes before flat-horizon sunrise to start sampling (default 90). */
  minutesBeforeSunrise?: number;
  /** Minutes after flat-horizon sunrise to stop sampling (default 240). */
  minutesAfterSunrise?: number;
}

export interface RidgeCrossingOptions {
  /**
   * Which point of the solar disc must clear the ridge: "upper" (default,
   * R6 behavior — center altitude + solar semidiameter) or "center".
   */
  limb?: "upper" | "center";
}

export interface RidgeCrossing {
  /** Crossing instant, UTC. */
  time: Date;
  /** True azimuth of the sun at the crossing, degrees. */
  azimuthDeg: number;
  /** Apparent altitude of the tracked limb at the crossing, degrees. */
  limbAltitudeDeg: number;
  /** Interpolated ridge elevation at the crossing azimuth, degrees. */
  ridgeElevationDeg: number;
}

const MINUTE_MS = 60_000;
/** How far past nautical dawn to look for a ridge crossing. */
const CROSSING_SEARCH_LIMIT_MS = 10 * 60 * MINUTE_MS;
/** The root search stops when the bracket is narrower than this. */
const CROSSING_PRECISION_MS = 500;

function toObserver(location: ObserverLocation): Observer {
  return new Observer(
    location.latitude,
    location.longitude,
    location.elevationMeters,
  );
}

/**
 * Sun's true azimuth and disc-center altitude at an instant, as seen from
 * the observer (topocentric, equator-of-date, aberration-corrected).
 */
export function sunPosition(
  date: Date,
  observer: ObserverLocation,
  refraction: RefractionOption = "normal",
): SunPositionResult {
  const obs = toObserver(observer);
  const time = MakeTime(date);
  const equatorial = Equator(Body.Sun, time, obs, true, true);
  const horizontal = Horizon(
    time,
    obs,
    equatorial.ra,
    equatorial.dec,
    refraction === "normal" ? "normal" : undefined,
  );
  return { azimuthDeg: horizontal.azimuth, altitudeDeg: horizontal.altitude };
}

/**
 * Standard (flat-horizon) sunrise: the first moment after `searchStart`
 * when the sun's upper limb reaches the apparent sea-level horizon.
 * Returns null if no sunrise occurs within one day.
 */
export function flatHorizonSunrise(
  searchStart: Date,
  observer: ObserverLocation,
): Date | null {
  const rise = SearchRiseSet(Body.Sun, toObserver(observer), +1, searchStart, 1);
  return rise ? rise.date : null;
}

/**
 * Sampled sun track for the calendar day starting at `dayStart` (pass the
 * local midnight instant, as UTC). Samples run from before flat-horizon
 * sunrise through mid-morning for the silhouette overlay. Returns an empty
 * array if the sun does not rise within a day of `dayStart`.
 */
export function sunPathForDate(
  dayStart: Date,
  observer: ObserverLocation,
  options: SunPathOptions = {},
): SunPathSample[] {
  const {
    stepMinutes = 5,
    minutesBeforeSunrise = 90,
    minutesAfterSunrise = 240,
  } = options;
  const sunrise = flatHorizonSunrise(dayStart, observer);
  if (!sunrise) return [];

  const samples: SunPathSample[] = [];
  for (let m = -minutesBeforeSunrise; m <= minutesAfterSunrise; m += stepMinutes) {
    const time = new Date(sunrise.getTime() + m * MINUTE_MS);
    const { azimuthDeg, altitudeDeg } = sunPosition(time, observer);
    samples.push({ time, azimuthDeg, altitudeDeg });
  }
  return samples;
}

/**
 * Earliest instant after nautical dawn (first one following `searchStart`)
 * when the tracked limb's apparent altitude reaches the ridge line at the
 * sun's current azimuth (R6). Because the horizon profile is irregular, the
 * difference function (limb altitude minus interpolated ridge elevation) is
 * searched directly: minute steps to bracket the sign change, then
 * astronomy-engine's root finder to sub-second precision. Returns null if there
 * is no nautical dawn within
 * one day or the sun never clears the ridge within the search window.
 */
export function findRidgeCrossing(
  searchStart: Date,
  observer: ObserverLocation,
  profile: HorizonProfile,
  options: RidgeCrossingOptions = {},
): RidgeCrossing | null {
  const limbOffsetDeg =
    (options.limb ?? "upper") === "upper" ? SOLAR_SEMIDIAMETER_DEG : 0;

  const dawn = SearchAltitude(
    Body.Sun,
    toObserver(observer),
    +1,
    searchStart,
    1,
    NAUTICAL_DAWN_ALTITUDE_DEG,
  );
  if (!dawn) return null;

  const limbMinusRidge = (time: Date): number => {
    const position = sunPosition(time, observer);
    const ridge = horizonElevationAt(profile, position.azimuthDeg);
    return position.altitudeDeg + limbOffsetDeg - ridge;
  };

  const crossingAt = (time: Date): RidgeCrossing => {
    const position = sunPosition(time, observer);
    return {
      time,
      azimuthDeg: position.azimuthDeg,
      limbAltitudeDeg: position.altitudeDeg + limbOffsetDeg,
      ridgeElevationDeg: horizonElevationAt(profile, position.azimuthDeg),
    };
  };

  const dawnDate = dawn.date;
  if (limbMinusRidge(dawnDate) >= 0) {
    // Already above the ridge at dawn: dawn is the earliest qualifying time.
    return crossingAt(dawnDate);
  }

  let previousMs = dawnDate.getTime();
  for (
    let offset = MINUTE_MS;
    offset <= CROSSING_SEARCH_LIMIT_MS;
    offset += MINUTE_MS
  ) {
    const currentMs = dawnDate.getTime() + offset;
    if (limbMinusRidge(new Date(currentMs)) >= 0) {
      // Bracketed: the scan guarantees the difference is negative at
      // `previousMs` and non-negative at `currentMs`, which is exactly the
      // sign change astronomy-engine's own root finder wants.
      const root = Search(
        (time) => limbMinusRidge(time.date),
        MakeTime(new Date(previousMs)),
        MakeTime(new Date(currentMs)),
        { dt_tolerance_seconds: CROSSING_PRECISION_MS / 1000 },
      );
      // A null return would mean the bracket did not hold; the upper end is
      // already at or above the ridge, so it is the safe answer.
      return crossingAt(root ? root.date : new Date(currentMs));
    }
    previousMs = currentMs;
  }
  return null;
}
