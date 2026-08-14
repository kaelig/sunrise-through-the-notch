/**
 * Config and data readers shared by the three build scripts (Node-only).
 *
 * Every reader fails loudly with the offending path in the message: a build
 * that quietly proceeds on a half-read horizon profile would emit five years of
 * confident sunrise times against terrain nobody validated.
 */

import { existsSync, readFileSync } from "node:fs";

import type { ObserverLocation } from "../src/lib/astronomy.ts";
import type { HorizonProfile } from "../src/lib/horizon.ts";

/**
 * Parses a JSON file. `hint` is appended to the missing-file error so each call
 * site can name the step that produces the file.
 */
export function readJson(path: string, hint: string): unknown {
  if (!existsSync(path)) {
    throw new Error(`missing ${path} — ${hint}`);
  }
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (cause) {
    throw new Error(`invalid JSON in ${path}: ${(cause as Error).message}`);
  }
}

export function readHorizonProfile(path: string): HorizonProfile {
  const raw = readJson(path, "run `npm run horizon` first");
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

/** The viewpoint config as an observer: `eyeElevationM` becomes the elevation. */
export function readViewpoint(path: string): ObserverLocation {
  const raw = readJson(path, "config/viewpoint.json is committed — restore it?");
  if (typeof raw !== "object" || raw === null) {
    throw new Error(`invalid ${path}: expected a viewpoint object`);
  }
  const { latitude, longitude, eyeElevationM } = raw as Record<string, unknown>;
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
  return { latitude, longitude, elevationMeters: eyeElevationM };
}
