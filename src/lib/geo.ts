/**
 * Shared spherical geometry (R1).
 *
 * Dependency-free on purpose: the terrain pipeline (`scripts/build-horizon.ts`,
 * Node-only) and the candidates page (browser bundle) both need the seed
 * bearing, and this module is the one place the formula lives so the two can
 * never drift apart.
 */

/** Radians per degree. */
export const DEG = Math.PI / 180;

/** Direction anchor from the plan (South Fork Tolt Reservoir), R1 seed. */
export const SEED_ANCHOR = { latitude: 47.701505, longitude: -121.65336 };

/** Initial great-circle bearing from point 1 toward point 2, degrees true. */
export function initialBearingDeg(
  lat1Deg: number,
  lon1Deg: number,
  lat2Deg: number,
  lon2Deg: number,
): number {
  const phi1 = lat1Deg * DEG;
  const phi2 = lat2Deg * DEG;
  const deltaLambda = (lon2Deg - lon1Deg) * DEG;
  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
  return ((Math.atan2(y, x) / DEG) + 360) % 360;
}
