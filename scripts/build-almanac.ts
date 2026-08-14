/**
 * U4 almanac build step (R3, R9, R14, KTD4).
 *
 * Derives one scored entry per America/Los_Angeles morning, from the build
 * year through build year + 4, against the committed horizon profile and the
 * notch named in config/notch.json, and writes data/almanac.json. Runs inside
 * `npm run build` before the bundle and the Netlify functions are built, so
 * the ESM JSON imports in both functions never dangle.
 *
 * The scoring, the window derivation, and the almanac assembly are pure and
 * live in src/lib (scoring.ts, almanac.ts); this file is the I/O shell plus
 * the loud build-time checks. Run it directly with `node scripts/build-almanac.ts`.
 *
 * Fails the build (non-zero exit, nothing written) on a malformed or unknown
 * notch selection, or on an alignment window too short to offer a backup
 * morning. Warns loudly when the notch is narrower than the sunrise's
 * day-to-day drift.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  buildAlmanac,
  maxDailyDriftNearWindows,
  type Almanac,
  type AlmanacNotch,
  type CrossingSupplier,
} from "../src/lib/almanac.ts";
import { findRidgeCrossing, type ObserverLocation } from "../src/lib/astronomy.ts";
import type { HorizonProfile, NotchCandidate } from "../src/lib/horizon.ts";
import { parseNotchConfig, resolveNotch } from "../src/lib/notch-config.ts";
import {
  MINIMUM_WINDOW_MORNINGS,
  checkNotchWidth,
  findUndersizedWindows,
} from "../src/lib/scoring.ts";

/** How many years past the build year the almanac covers (KTD4). */
export const ALMANAC_SPAN_YEARS = 5;

function readJson(path: string): unknown {
  if (!existsSync(path)) {
    throw new Error(`missing ${path} — run \`npm run horizon\` first?`);
  }
  const text = readFileSync(path, "utf8");
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new Error(`invalid JSON in ${path}: ${(cause as Error).message}`);
  }
}

function readCandidates(path: string): NotchCandidate[] {
  const raw = readJson(path);
  if (!Array.isArray(raw)) {
    throw new Error(`invalid ${path}: expected an array of notch candidates`);
  }
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) {
      throw new Error(`invalid ${path}: every candidate must be an object`);
    }
    const candidate = entry as Record<string, unknown>;
    if (typeof candidate["id"] !== "string") {
      throw new Error(`invalid ${path}: every candidate needs a string id`);
    }
    for (const key of ["azimuthLeft", "azimuthRight", "azimuthCenter", "widthDeg"]) {
      if (typeof candidate[key] !== "number" || !Number.isFinite(candidate[key])) {
        throw new Error(
          `invalid ${path}: candidate ${candidate["id"] as string} has no numeric ${key}`,
        );
      }
    }
  }
  return raw as NotchCandidate[];
}

function readHorizonProfile(path: string): HorizonProfile {
  const raw = readJson(path);
  if (typeof raw !== "object" || raw === null) {
    throw new Error(`invalid ${path}: expected a horizon profile object`);
  }
  const profile = raw as Record<string, unknown>;
  const { azimuthStart, azimuthStep, elevations } = profile;
  if (typeof azimuthStart !== "number" || typeof azimuthStep !== "number") {
    throw new Error(`invalid ${path}: azimuthStart and azimuthStep must be numbers`);
  }
  if (!Array.isArray(elevations) || elevations.length === 0) {
    throw new Error(`invalid ${path}: elevations must be a non-empty array`);
  }
  return { azimuthStart, azimuthStep, elevations: elevations as number[] };
}

function readViewpoint(path: string): ObserverLocation {
  const raw = readJson(path);
  if (typeof raw !== "object" || raw === null) {
    throw new Error(`invalid ${path}: expected a viewpoint object`);
  }
  const { latitude, longitude, eyeElevationM } = raw as Record<string, unknown>;
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    typeof eyeElevationM !== "number"
  ) {
    throw new Error(
      `invalid ${path}: expected numeric latitude, longitude, eyeElevationM`,
    );
  }
  return { latitude, longitude, elevationMeters: eyeElevationM };
}

/**
 * Reads config/notch.json and data/candidates.json and resolves the selection
 * (KTD13). Throws — loudly and specifically — rather than let the build derive
 * five years of confident sunrise times against a notch nobody chose.
 */
export function loadNotchSelection(root: string): AlmanacNotch {
  const config = parseNotchConfig(readJson(join(root, "config", "notch.json")));
  const candidates = readCandidates(join(root, "data", "candidates.json"));
  const selected = resolveNotch(config, candidates);
  return {
    candidateId: selected.candidateId,
    azimuthLeft: selected.azimuthLeft,
    azimuthRight: selected.azimuthRight,
    azimuthCenter: selected.azimuthCenter,
    widthDeg: selected.widthDeg,
    validated: selected.validated,
  };
}

/** Rounds to `digits` decimals; keeps the emitted JSON small and stable. */
function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * The real crossing computation (R6): the upper limb clearing the ridge line,
 * searched from each LA midnight via nautical dawn.
 */
export function createCrossingSupplier(
  observer: ObserverLocation,
  profile: HorizonProfile,
): CrossingSupplier {
  return (_date, searchStartUtc) => {
    const crossing = findRidgeCrossing(searchStartUtc, observer, profile, {
      limb: "upper",
    });
    if (!crossing) return null;
    return {
      crossingUtc: new Date(
        Math.round(crossing.time.getTime() / 1000) * 1000,
      ).toISOString(),
      azimuthDeg: round(crossing.azimuthDeg, 4),
    };
  };
}

export function serializeAlmanac(almanac: Almanac): string {
  return `${JSON.stringify(almanac)}\n`;
}

/** One line per window for the build log. */
export function formatWindowLine(window: Almanac["windows"][number]): string {
  return (
    `  ${window.id}: ${window.firstDate}..${window.lastDate} ` +
    `(${window.dayCount} mornings), peak ${window.peakDate} score ${window.peakScore}`
  );
}

async function main(): Promise<void> {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const startedAt = Date.now();

  const notch = loadNotchSelection(root);
  const profile = readHorizonProfile(join(root, "data", "horizon.json"));
  const observer = readViewpoint(join(root, "config", "viewpoint.json"));

  // Build-time clock: the span rolls forward with every deploy (KTD4).
  const generatedAt = new Date();
  const startYear = generatedAt.getFullYear();
  const endYear = startYear + ALMANAC_SPAN_YEARS - 1;

  console.log(
    `notch ${notch.candidateId}: ${notch.azimuthLeft.toFixed(2)}-` +
      `${notch.azimuthRight.toFixed(2)} deg, center ${notch.azimuthCenter.toFixed(2)} deg, ` +
      `width ${notch.widthDeg.toFixed(2)} deg (validated: ${String(notch.validated)})`,
  );
  console.log(`computing ridge crossings for ${startYear}-01-01..${endYear}-12-31...`);

  const almanac = buildAlmanac({
    startYear,
    endYear,
    notch,
    generatedAt,
    crossingFor: createCrossingSupplier(observer, profile),
  });

  const missing = almanac.days.filter((day) => day.crossingUtc === null);
  console.log(
    `  ${almanac.days.length} mornings, ${almanac.days.length - missing.length} crossings ` +
      `(${((Date.now() - startedAt) / 1000).toFixed(1)}s)`,
  );
  if (missing.length > 0) {
    console.warn(
      `WARNING: ${missing.length} morning(s) had no ridge crossing and scored 0: ` +
        `${missing.slice(0, 5).map((day) => day.date).join(", ")}` +
        (missing.length > 5 ? ", ..." : ""),
    );
  }

  // Dependencies assumption: the notch has to span materially more azimuth
  // than the sunrise drifts in a day, or a window collapses to one morning.
  const drift = maxDailyDriftNearWindows(almanac);
  const widthCheck = checkNotchWidth(notch.widthDeg, drift);
  console.log(widthCheck.message);
  if (widthCheck.narrow) {
    console.warn(
      `WARNING: notch narrower than ${widthCheck.minimumWidthDeg.toFixed(2)} deg — ` +
        "the best-plus-backup verdict (R6) degrades to a single morning.",
    );
  } else if (widthCheck.narrowerThanTwoDaysDrift) {
    console.warn(
      "WARNING: notch spans under two days of sunrise drift — windows will be short.",
    );
  }

  console.log(`windows (${almanac.windows.length}):`);
  for (const window of almanac.windows) {
    console.log(formatWindowLine(window));
  }

  const undersized = findUndersizedWindows(almanac.windows);
  if (undersized.length > 0) {
    console.error(
      `STOP CONDITION: ${undersized.length} window(s) hold fewer than ` +
        `${MINIMUM_WINDOW_MORNINGS} mornings — the notch geometry cannot support ` +
        "a best-plus-backup verdict (R6). Nothing was written.",
    );
    for (const window of undersized) {
      console.error(formatWindowLine(window));
    }
    process.exitCode = 1;
    return;
  }
  if (almanac.windows.length === 0) {
    console.error(
      "STOP CONDITION: the selected notch produces no alignment window in five " +
        "years — check config/notch.json against the candidates page. Nothing was written.",
    );
    process.exitCode = 1;
    return;
  }

  const outputPath = join(root, "data", "almanac.json");
  mkdirSync(join(root, "data"), { recursive: true });
  writeFileSync(outputPath, serializeAlmanac(almanac));
  console.log(`wrote data/almanac.json (${almanac.days.length} mornings)`);
}

const isMain =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  await main();
}
