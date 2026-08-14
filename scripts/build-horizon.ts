/**
 * U2 terrain pipeline (R1, R11): turns AWS Terrarium elevation tiles into the
 * committed eastern-horizon profile (data/horizon.json) and enumerated notch
 * candidates (data/candidates.json) for the fixed Goat Hill viewpoint.
 *
 * Pure geometry and detection live in exported functions parameterized by an
 * `elevationAt(lat, lon)` sampler so tests inject synthetic terrain; the
 * tile-fetching sampler and CLI entry point live behind the main guard below.
 *
 * Run via `npm run horizon`. Tiles are cached in .tiles-cache/ (gitignored);
 * reruns never refetch. Keyless per KTD2 — no API keys anywhere.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pngjs from "pngjs";
import type { HorizonProfile, NotchCandidate } from "../src/lib/horizon.ts";

const DEG = Math.PI / 180;

export const EARTH_RADIUS_M = 6371000;
export const DEFAULT_REFRACTION_K = 0.13;

/** Effective earth radius R/(1-k) folding standard refraction into curvature. */
export function effectiveEarthRadiusM(
  refractionK: number = DEFAULT_REFRACTION_K,
): number {
  return EARTH_RADIUS_M / (1 - refractionK);
}

/** Tilezen Terrarium decode: elevation = (R*256 + G + B/256) - 32768. */
export function terrariumElevation(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/** Apparent drop of the geoid at distance d, curvature and refraction combined. */
export function curvatureDropM(
  distanceM: number,
  refractionK: number = DEFAULT_REFRACTION_K,
): number {
  return (distanceM * distanceM) / (2 * effectiveEarthRadiusM(refractionK));
}

/**
 * Apparent elevation angle (degrees) of terrain at height `terrainM` seen from
 * eye height `eyeM` at ground distance `distanceM`:
 * atan((h_terrain - h_eye)/d - d/(2*R_eff)), KTD3.
 */
export function apparentElevationDeg(
  terrainM: number,
  eyeM: number,
  distanceM: number,
  refractionK: number = DEFAULT_REFRACTION_K,
): number {
  const slope =
    (terrainM - eyeM) / distanceM -
    distanceM / (2 * effectiveEarthRadiusM(refractionK));
  return Math.atan(slope) / DEG;
}

/** Destination point at `bearingDeg` and `distanceM` on a spherical earth. */
export function destinationPoint(
  latDeg: number,
  lonDeg: number,
  bearingDeg: number,
  distanceM: number,
): { latDeg: number; lonDeg: number } {
  const delta = distanceM / EARTH_RADIUS_M;
  const theta = bearingDeg * DEG;
  const phi1 = latDeg * DEG;
  const lambda1 = lonDeg * DEG;
  const sinPhi2 =
    Math.sin(phi1) * Math.cos(delta) +
    Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
  const phi2 = Math.asin(sinPhi2);
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
      Math.cos(delta) - Math.sin(phi1) * sinPhi2,
    );
  return { latDeg: phi2 / DEG, lonDeg: lambda2 / DEG };
}

/** Initial great-circle bearing from point 1 toward point 2, degrees true. */
export function initialBearingDeg(
  lat1Deg: number,
  lon1Deg: number,
  lat2Deg: number,
  lon2Deg: number,
): number {
  const phi1 = lat1Deg * DEG;
  const phi2 = lat2Deg * DEG;
  const dLambda = (lon2Deg - lon1Deg) * DEG;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return ((Math.atan2(y, x) / DEG) + 360) % 360;
}

export interface RayMarchParams {
  latitudeDeg: number;
  longitudeDeg: number;
  eyeElevationM: number;
  azimuthStartDeg: number;
  azimuthEndDeg: number;
  azimuthStepDeg: number;
  sampleStepM: number;
  maxDistanceM: number;
  refractionK: number;
}

export function azimuthCount(params: RayMarchParams): number {
  return (
    Math.round(
      (params.azimuthEndDeg - params.azimuthStartDeg) / params.azimuthStepDeg,
    ) + 1
  );
}

/**
 * Visits every (azimuth, distance) sample of the march in a fixed order.
 * Both tile enumeration and the march itself use this, so the set of terrain
 * points touched is identical by construction.
 */
export function forEachSample(
  params: RayMarchParams,
  visit: (
    azimuthIndex: number,
    distanceM: number,
    latDeg: number,
    lonDeg: number,
  ) => void,
): void {
  const count = azimuthCount(params);
  const steps = Math.floor(params.maxDistanceM / params.sampleStepM);
  for (let i = 0; i < count; i++) {
    const azimuth = params.azimuthStartDeg + i * params.azimuthStepDeg;
    for (let j = 1; j <= steps; j++) {
      const d = j * params.sampleStepM;
      const point = destinationPoint(
        params.latitudeDeg,
        params.longitudeDeg,
        azimuth,
        d,
      );
      visit(i, d, point.latDeg, point.lonDeg);
    }
  }
}

/**
 * Ray-march the horizon: per azimuth, the max apparent elevation angle along
 * the ray and the distance (km) of the sample that produced it.
 */
export function computeHorizon(
  params: RayMarchParams,
  elevationAt: (latDeg: number, lonDeg: number) => number,
): { profile: HorizonProfile; maxDistancesKm: number[] } {
  const count = azimuthCount(params);
  const elevations = Array.from({ length: count }, () => -Infinity);
  const maxDistancesKm = Array.from({ length: count }, () => 0);
  forEachSample(params, (i, d, lat, lon) => {
    const angle = apparentElevationDeg(
      elevationAt(lat, lon),
      params.eyeElevationM,
      d,
      params.refractionK,
    );
    if (angle > (elevations[i] as number)) {
      elevations[i] = angle;
      maxDistancesKm[i] = d / 1000;
    }
  });
  return {
    profile: {
      azimuthStart: params.azimuthStartDeg,
      azimuthStep: params.azimuthStepDeg,
      elevations,
    },
    maxDistancesKm,
  };
}

interface RawNotch {
  leftIdx: number;
  rightIdx: number;
  floorIdx: number;
  depthDeg: number;
}

/**
 * Candidate notches: local depressions at least `minDepthDeg` deep between
 * shoulder maxima (KTD3). For each local minimum, walk outward while terrain
 * stays at or above the floor; the shoulder on each side is the nearest
 * highest point reached (prominence-style walk). Depth is the lower shoulder
 * minus the floor. Every depression clearing the threshold is emitted — nested
 * ones included, since F3 has the owner select the real notch from the full
 * enumeration; only byte-identical spans (plateau minima reporting the same
 * basin twice) are deduplicated.
 */
export function detectCandidates(
  profile: HorizonProfile,
  maxDistancesKm: number[],
  minDepthDeg = 0.3,
): NotchCandidate[] {
  const e = profile.elevations;
  const n = e.length;
  const raws: RawNotch[] = [];

  for (let i = 1; i < n - 1; i++) {
    const v = e[i] as number;
    const left = e[i - 1] as number;
    const right = e[i + 1] as number;
    const isLocalMin = left >= v && right >= v && (left > v || right > v);
    if (!isLocalMin) continue;

    let bestLeft = -Infinity;
    let bestLeftIdx = i;
    for (let j = i - 1; j >= 0; j--) {
      const value = e[j] as number;
      if (value < v) break;
      if (value > bestLeft) {
        bestLeft = value;
        bestLeftIdx = j;
      }
    }
    let bestRight = -Infinity;
    let bestRightIdx = i;
    for (let j = i + 1; j < n; j++) {
      const value = e[j] as number;
      if (value < v) break;
      if (value > bestRight) {
        bestRight = value;
        bestRightIdx = j;
      }
    }
    const depthDeg = Math.min(bestLeft, bestRight) - v;
    if (!(depthDeg >= minDepthDeg)) continue;

    let floorIdx = i;
    for (let j = bestLeftIdx + 1; j < bestRightIdx; j++) {
      if ((e[j] as number) < (e[floorIdx] as number)) floorIdx = j;
    }
    raws.push({ leftIdx: bestLeftIdx, rightIdx: bestRightIdx, floorIdx, depthDeg });
  }

  const seenSpans = new Set<string>();
  const kept = raws.filter((raw) => {
    const key = `${raw.leftIdx}:${raw.rightIdx}`;
    if (seenSpans.has(key)) return false;
    seenSpans.add(key);
    return true;
  });
  kept.sort((a, b) => a.floorIdx - b.floorIdx || a.leftIdx - b.leftIdx);

  const usedIds = new Map<string, number>();
  return kept.map((raw) => {
    const azimuthAt = (idx: number): number =>
      profile.azimuthStart + idx * profile.azimuthStep;
    const azimuthCenter = azimuthAt(raw.floorIdx);
    const baseId = `notch-${String(Math.round(azimuthCenter)).padStart(3, "0")}`;
    const seen = usedIds.get(baseId) ?? 0;
    usedIds.set(baseId, seen + 1);
    const id = seen === 0 ? baseId : `${baseId}-${String.fromCharCode(97 + seen)}`;
    return {
      id,
      azimuthLeft: azimuthAt(raw.leftIdx),
      azimuthRight: azimuthAt(raw.rightIdx),
      azimuthCenter,
      widthDeg: azimuthAt(raw.rightIdx) - azimuthAt(raw.leftIdx),
      depthDeg: raw.depthDeg,
      floorElevationDeg: profile.elevations[raw.floorIdx] as number,
      distanceKm: maxDistancesKm[raw.floorIdx] as number,
    };
  });
}

/** Round to 5 decimals, normalizing -0 to 0, for byte-stable output. */
export function round5(value: number): number {
  const rounded = Math.round(value * 1e5) / 1e5;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Deterministic horizon JSON: rounded numbers, stable keys, trailing newline. */
export function serializeHorizon(profile: HorizonProfile): string {
  const output = {
    azimuthStart: round5(profile.azimuthStart),
    azimuthStep: round5(profile.azimuthStep),
    elevations: profile.elevations.map(round5),
  };
  return `${JSON.stringify(output, null, 2)}\n`;
}

/** Deterministic candidates JSON: rounded numbers, stable keys, trailing newline. */
export function serializeCandidates(candidates: NotchCandidate[]): string {
  const output = candidates.map((c) => ({
    id: c.id,
    azimuthLeft: round5(c.azimuthLeft),
    azimuthRight: round5(c.azimuthRight),
    azimuthCenter: round5(c.azimuthCenter),
    widthDeg: round5(c.widthDeg),
    depthDeg: round5(c.depthDeg),
    floorElevationDeg: round5(c.floorElevationDeg),
    distanceKm: round5(c.distanceKm),
  }));
  return `${JSON.stringify(output, null, 2)}\n`;
}

// ---------------------------------------------------------------------------
// Web Mercator tile math (zoom-13 Terrarium tiles, 256 px)
// ---------------------------------------------------------------------------

export const TILE_ZOOM = 13;
export const TILE_SIZE = 256;

/** Global Web Mercator pixel coordinates at a zoom level. */
export function lonLatToGlobalPixel(
  lonDeg: number,
  latDeg: number,
  zoom: number,
): { x: number; y: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const x = ((lonDeg + 180) / 360) * scale;
  const sinLat = Math.sin(latDeg * DEG);
  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

// ---------------------------------------------------------------------------
// Build-only: tile fetching, sampler, CLI
// ---------------------------------------------------------------------------

const TILE_URL = (x: number, y: number): string =>
  `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${TILE_ZOOM}/${x}/${y}.png`;

function clampPixel(value: number, scale: number): number {
  return Math.min(Math.max(value, 0), scale - 1);
}

/** Tile keys ("x/y") whose pixels any bilinear lookup of the march touches. */
function enumerateTiles(params: RayMarchParams): string[] {
  const scale = TILE_SIZE * 2 ** TILE_ZOOM;
  const tiles = new Set<string>();
  forEachSample(params, (_i, _d, lat, lon) => {
    const { x, y } = lonLatToGlobalPixel(lon, lat, TILE_ZOOM);
    const x0 = Math.floor(x - 0.5);
    const y0 = Math.floor(y - 0.5);
    for (const px of [x0, x0 + 1]) {
      for (const py of [y0, y0 + 1]) {
        const tx = Math.floor(clampPixel(px, scale) / TILE_SIZE);
        const ty = Math.floor(clampPixel(py, scale) / TILE_SIZE);
        tiles.add(`${tx}/${ty}`);
      }
    }
  });
  return [...tiles].sort();
}

async function fetchTileBuffer(x: number, y: number): Promise<Buffer> {
  const url = TILE_URL(x, y);
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${url}`);
      }
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
      }
    }
  }
  throw new Error(`failed to fetch ${url}: ${String(lastError)}`);
}

/** Load all tiles (disk cache first, then S3 with modest concurrency). */
async function loadTiles(
  keys: string[],
  cacheDir: string,
  concurrency = 8,
): Promise<Map<string, Buffer>> {
  mkdirSync(cacheDir, { recursive: true });
  const decoded = new Map<string, Buffer>();
  let fetched = 0;
  let cached = 0;
  let next = 0;

  const worker = async (): Promise<void> => {
    while (next < keys.length) {
      const key = keys[next++] as string;
      const [x, y] = key.split("/").map(Number) as [number, number];
      const cachePath = join(cacheDir, `${TILE_ZOOM}-${x}-${y}.png`);
      let buffer: Buffer;
      if (existsSync(cachePath)) {
        buffer = readFileSync(cachePath);
        cached++;
      } else {
        buffer = await fetchTileBuffer(x, y);
        const tempPath = `${cachePath}.tmp-${process.pid}`;
        writeFileSync(tempPath, buffer);
        renameSync(tempPath, cachePath);
        fetched++;
        if (fetched % 25 === 0) {
          console.log(`  fetched ${fetched} tiles...`);
        }
      }
      const png = pngjs.PNG.sync.read(buffer);
      if (png.width !== TILE_SIZE || png.height !== TILE_SIZE) {
        throw new Error(`tile ${key} is ${png.width}x${png.height}, expected 256x256`);
      }
      decoded.set(key, png.data);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, keys.length) }, () => worker()),
  );
  console.log(`  tiles ready: ${cached} from cache, ${fetched} fetched`);
  return decoded;
}

/** Bilinear DEM sampler over preloaded zoom-13 Terrarium tiles. */
function createTileSampler(
  tiles: Map<string, Buffer>,
): (latDeg: number, lonDeg: number) => number {
  const scale = TILE_SIZE * 2 ** TILE_ZOOM;
  const pixelElevation = (px: number, py: number): number => {
    const cx = clampPixel(px, scale);
    const cy = clampPixel(py, scale);
    const tx = Math.floor(cx / TILE_SIZE);
    const ty = Math.floor(cy / TILE_SIZE);
    const data = tiles.get(`${tx}/${ty}`);
    if (data === undefined) {
      throw new Error(`tile ${tx}/${ty} not preloaded`);
    }
    const idx = ((cy - ty * TILE_SIZE) * TILE_SIZE + (cx - tx * TILE_SIZE)) * 4;
    return terrariumElevation(
      data[idx] as number,
      data[idx + 1] as number,
      data[idx + 2] as number,
    );
  };
  return (latDeg, lonDeg) => {
    const { x, y } = lonLatToGlobalPixel(lonDeg, latDeg, TILE_ZOOM);
    const gx = x - 0.5;
    const gy = y - 0.5;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const e00 = pixelElevation(x0, y0);
    const e10 = pixelElevation(x0 + 1, y0);
    const e01 = pixelElevation(x0, y0 + 1);
    const e11 = pixelElevation(x0 + 1, y0 + 1);
    return (
      e00 * (1 - fx) * (1 - fy) +
      e10 * fx * (1 - fy) +
      e01 * (1 - fx) * fy +
      e11 * fx * fy
    );
  };
}

interface ViewpointConfig {
  latitude: number;
  longitude: number;
  eyeElevationM: number;
}

function readViewpoint(path: string): ViewpointConfig {
  const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  const { latitude, longitude, eyeElevationM } = raw;
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    typeof eyeElevationM !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    !Number.isFinite(eyeElevationM)
  ) {
    throw new Error(
      `invalid ${path}: expected numeric latitude, longitude, eyeElevationM`,
    );
  }
  return { latitude, longitude, eyeElevationM };
}

/** Direction anchor from the plan (South Fork Tolt Reservoir), R1 seed. */
const SEED_ANCHOR = { latitude: 47.701505, longitude: -121.65336 };

async function main(): Promise<void> {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const viewpoint = readViewpoint(join(root, "config", "viewpoint.json"));
  const params: RayMarchParams = {
    latitudeDeg: viewpoint.latitude,
    longitudeDeg: viewpoint.longitude,
    eyeElevationM: viewpoint.eyeElevationM,
    azimuthStartDeg: 60,
    azimuthEndDeg: 120,
    azimuthStepDeg: 0.05,
    sampleStepM: 30,
    maxDistanceM: 80000,
    refractionK: DEFAULT_REFRACTION_K,
  };

  console.log("enumerating tiles touched by the march...");
  const tileKeys = enumerateTiles(params);
  console.log(`  ${tileKeys.length} zoom-${TILE_ZOOM} tiles needed`);

  const tiles = await loadTiles(tileKeys, join(root, ".tiles-cache"));
  const elevationAt = createTileSampler(tiles);

  console.log("ray-marching 60-120 deg at 0.05 deg steps, 30 m samples to 80 km...");
  const { profile, maxDistancesKm } = computeHorizon(params, elevationAt);
  const candidates = detectCandidates(profile, maxDistancesKm);

  mkdirSync(join(root, "data"), { recursive: true });
  writeFileSync(join(root, "data", "horizon.json"), serializeHorizon(profile));
  writeFileSync(
    join(root, "data", "candidates.json"),
    serializeCandidates(candidates),
  );
  console.log("wrote data/horizon.json and data/candidates.json");

  const seedBearing = initialBearingDeg(
    viewpoint.latitude,
    viewpoint.longitude,
    SEED_ANCHOR.latitude,
    SEED_ANCHOR.longitude,
  );
  console.log(`\nseed bearing toward the Tolt anchor: ${seedBearing.toFixed(2)} deg true`);
  if (candidates.length === 0) {
    console.error(
      "STOP CONDITION: no notch candidate found anywhere in the 60-120 deg span " +
        "(plan Goal Capsule) — surface to the owner before proceeding.",
    );
    process.exitCode = 1;
    return;
  }
  console.log(`${candidates.length} candidate(s):`);
  for (const c of candidates) {
    const nearSeed =
      c.azimuthLeft <= seedBearing && seedBearing <= c.azimuthRight
        ? "  <-- contains seed bearing"
        : "";
    console.log(
      `  ${c.id}: center ${c.azimuthCenter.toFixed(2)} deg, ` +
        `${c.azimuthLeft.toFixed(2)}-${c.azimuthRight.toFixed(2)} deg, ` +
        `width ${c.widthDeg.toFixed(2)} deg, depth ${c.depthDeg.toFixed(2)} deg, ` +
        `floor ${c.floorElevationDeg.toFixed(2)} deg at ${c.distanceKm.toFixed(1)} km` +
        nearSeed,
    );
  }
}

const isMain =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  await main();
}
