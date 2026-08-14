/**
 * Shared horizon contract: the terrain pipeline (scripts/build-horizon.ts)
 * emits these shapes into data/horizon.json and data/candidates.json; the
 * astronomy crossing search, the silhouette view, and the candidates page
 * consume them. Angles are degrees: azimuth is true bearing, elevation is
 * apparent elevation angle at the viewpoint (refraction-corrected).
 */

export interface HorizonProfile {
  /** First sampled azimuth, degrees true. */
  azimuthStart: number;
  /** Sampling step, degrees. */
  azimuthStep: number;
  /** Apparent elevation angle per azimuth sample, degrees. */
  elevations: number[];
}

export interface NotchCandidate {
  /** Stable id referenced by config/notch.json, e.g. "notch-091". */
  id: string;
  /** Left (northern) shoulder azimuth, degrees true. */
  azimuthLeft: number;
  /** Right (southern) shoulder azimuth, degrees true. */
  azimuthRight: number;
  /** Azimuth of the deepest point, degrees true. */
  azimuthCenter: number;
  /** azimuthRight - azimuthLeft, degrees. */
  widthDeg: number;
  /** Shoulder height above the floor (lower shoulder minus floor), degrees. */
  depthDeg: number;
  /** Elevation angle at the notch floor, degrees. */
  floorElevationDeg: number;
  /** Distance from viewpoint to the terrain forming the notch floor, km. */
  distanceKm: number;
}

/**
 * Apparent horizon elevation at an arbitrary azimuth, linearly interpolated
 * between profile samples. Azimuths outside the sampled span clamp to the
 * nearest edge sample.
 */
export function horizonElevationAt(
  profile: HorizonProfile,
  azimuthDeg: number,
): number {
  const { azimuthStart, azimuthStep, elevations } = profile;
  if (elevations.length === 0) {
    throw new Error("horizon profile has no samples");
  }
  const position = (azimuthDeg - azimuthStart) / azimuthStep;
  const last = elevations.length - 1;
  if (position <= 0) return elevations[0]!;
  if (position >= last) return elevations[last]!;
  const lower = Math.floor(position);
  const t = position - lower;
  return elevations[lower]! * (1 - t) + elevations[lower + 1]! * t;
}
