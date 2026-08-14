/**
 * Pure SVG path-data generation for the horizon silhouette and sun track
 * (R2, KTD12). No DOM, no browser globals: `src/silhouette.ts` renders these
 * strings into the page, and the U9 build-time social-card script consumes
 * the same functions in Node.
 *
 * ## Coordinate mapping
 *
 * A `SilhouetteMapping` defines an SVG viewBox `0 0 width height` and the
 * linear angle→coordinate transform into it:
 *
 * - x: `azimuthMinDeg` → 0, `azimuthMaxDeg` → `width` (azimuth grows east to
 *   south, left to right — the sweep is 60–120° true by default).
 * - y: `elevationMinDeg` → `height` (bottom), `elevationMaxDeg` → 0 (top).
 *
 * The default mapping exaggerates the vertical scale on purpose: the ridge
 * spans only ~0.7–1.9° of elevation while the sun climbs past 15°, so the
 * elevation window is a narrow band (−0.3°..4°) that keeps the terrain relief
 * readable. Angles above `elevationMaxDeg` map to negative y — above the
 * viewBox — and are clipped by the SVG viewport rather than clamped, so the
 * sun track simply exits through the top of the scene.
 *
 * Coordinates are rounded to two decimals so path strings are deterministic
 * and snapshot-stable.
 */

import { type HorizonProfile, horizonElevationAt } from "./horizon.ts";

export interface SilhouetteMapping {
  /** viewBox width, SVG user units. */
  width: number;
  /** viewBox height, SVG user units. */
  height: number;
  /** Azimuth rendered at x = 0, degrees true. */
  azimuthMinDeg: number;
  /** Azimuth rendered at x = width, degrees true. */
  azimuthMaxDeg: number;
  /** Elevation rendered at y = height (bottom edge), degrees. */
  elevationMinDeg: number;
  /** Elevation rendered at y = 0 (top edge), degrees. */
  elevationMaxDeg: number;
}

/**
 * Default scene: the full 60–120° terrain sweep, elevation window −0.3°..4°
 * (~4.3× vertical exaggeration at 1000×280).
 */
export const DEFAULT_SILHOUETTE_MAPPING: SilhouetteMapping = {
  width: 1000,
  height: 280,
  azimuthMinDeg: 60,
  azimuthMaxDeg: 120,
  elevationMinDeg: -0.3,
  elevationMaxDeg: 4,
};

/** An az/alt sample of the sun's path (matches astronomy's SunPathSample). */
export interface TrackPoint {
  /** True azimuth of the sun's center, degrees. */
  azimuthDeg: number;
  /** Apparent altitude of the sun's center, degrees. */
  altitudeDeg: number;
}

/** Rounds to two decimals and normalizes negative zero. */
function round(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/** x coordinate for an azimuth, SVG user units. */
export function azimuthToX(mapping: SilhouetteMapping, azimuthDeg: number): number {
  const { width, azimuthMinDeg, azimuthMaxDeg } = mapping;
  return round(((azimuthDeg - azimuthMinDeg) / (azimuthMaxDeg - azimuthMinDeg)) * width);
}

/** y coordinate for an elevation angle, SVG user units (top of viewBox is 0). */
export function elevationToY(mapping: SilhouetteMapping, elevationDeg: number): number {
  const { height, elevationMinDeg, elevationMaxDeg } = mapping;
  return round(
    height - ((elevationDeg - elevationMinDeg) / (elevationMaxDeg - elevationMinDeg)) * height,
  );
}

function polyline(points: readonly { x: number; y: number }[]): string {
  return points
    .map(({ x, y }, index) => `${index === 0 ? "M" : "L"} ${x} ${y}`)
    .join(" ");
}

/**
 * The terrain as a filled shape: the ridge line across every profile sample,
 * closed down to the bottom edge of the viewBox.
 */
export function silhouettePathData(
  profile: HorizonProfile,
  mapping: SilhouetteMapping = DEFAULT_SILHOUETTE_MAPPING,
): string {
  const { azimuthStart, azimuthStep, elevations } = profile;
  if (elevations.length === 0) {
    throw new Error("horizon profile has no samples");
  }
  const ridge = elevations.map((elevation, index) => ({
    x: azimuthToX(mapping, azimuthStart + index * azimuthStep),
    y: elevationToY(mapping, elevation),
  }));
  const first = ridge[0]!;
  const last = ridge[ridge.length - 1]!;
  const bottom = round(mapping.height);
  return `${polyline(ridge)} L ${last.x} ${bottom} L ${first.x} ${bottom} Z`;
}

/**
 * The ridge line between two azimuths as an open polyline — used to stroke
 * the notch highlight. Ends are interpolated exactly; interior points fall on
 * the profile's sample grid.
 */
export function ridgeLinePathData(
  profile: HorizonProfile,
  mapping: SilhouetteMapping,
  azimuthFromDeg: number,
  azimuthToDeg: number,
): string {
  const { azimuthStart, azimuthStep } = profile;
  const points: { x: number; y: number }[] = [];
  const push = (azimuthDeg: number): void => {
    points.push({
      x: azimuthToX(mapping, azimuthDeg),
      y: elevationToY(mapping, horizonElevationAt(profile, azimuthDeg)),
    });
  };
  push(azimuthFromDeg);
  const firstIndex = Math.ceil((azimuthFromDeg - azimuthStart) / azimuthStep);
  for (let index = firstIndex; ; index += 1) {
    const azimuthDeg = azimuthStart + index * azimuthStep;
    if (azimuthDeg >= azimuthToDeg) break;
    if (azimuthDeg > azimuthFromDeg) push(azimuthDeg);
  }
  push(azimuthToDeg);
  return polyline(points);
}

/** Sampled sun-track points as an open polyline; empty string for no points. */
export function trackPathData(
  points: readonly TrackPoint[],
  mapping: SilhouetteMapping = DEFAULT_SILHOUETTE_MAPPING,
): string {
  if (points.length === 0) return "";
  return polyline(
    points.map((point) => ({
      x: azimuthToX(mapping, point.azimuthDeg),
      y: elevationToY(mapping, point.altitudeDeg),
    })),
  );
}

export interface SplitTrack {
  /** Samples up to and including the first at-or-above-ridge sample. */
  below: TrackPoint[];
  /** Samples from the first at-or-above-ridge sample onward. */
  above: TrackPoint[];
}

/**
 * Splits a chronological sun track at the ridge: everything before the sun's
 * center clears the interpolated ridge elevation goes in `below`, the rest in
 * `above`. The boundary sample appears in both so the two rendered paths meet
 * with no visual gap. If the sun never clears the ridge, `above` is empty.
 */
export function splitTrackAtRidge(
  points: readonly TrackPoint[],
  profile: HorizonProfile,
): SplitTrack {
  const firstAbove = points.findIndex(
    (point) => point.altitudeDeg >= horizonElevationAt(profile, point.azimuthDeg),
  );
  if (firstAbove === -1) {
    return { below: [...points], above: [] };
  }
  return {
    below: points.slice(0, firstAbove + 1),
    above: points.slice(firstAbove),
  };
}
