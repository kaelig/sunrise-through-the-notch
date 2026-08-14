/**
 * U5 pure path-data tests (plan test scenarios 1–3, node side).
 *
 * No DOM environment on purpose: this module also runs in the U9 build-time
 * social-card script, so these tests double as proof it needs no browser
 * globals. The KTD5 consistency block checks client-bundled astronomy against
 * the generated data/almanac.json for real dates.
 */

import { describe, expect, it } from "vite-plus/test";

import almanacJson from "../../data/almanac.json";
import horizonJson from "../../data/horizon.json";
import viewpointJson from "../../config/viewpoint.json";
import type { Almanac } from "./almanac.ts";
import { zonedMidnightUtc } from "./almanac.ts";
import { findRidgeCrossing, type ObserverLocation } from "./astronomy.ts";
import type { HorizonProfile } from "./horizon.ts";
import {
  DEFAULT_SILHOUETTE_MAPPING,
  azimuthToX,
  elevationToY,
  ridgeLinePathData,
  silhouettePathData,
  splitTrackAtRidge,
  trackPathData,
  type SilhouetteMapping,
} from "./silhouette-path.ts";

/** Tiny fixture: three samples spanning 80–100°, a 1°-deep dip at 90°. */
const fixtureProfile: HorizonProfile = {
  azimuthStart: 80,
  azimuthStep: 10,
  elevations: [2, 1, 2],
};

/** Round-number mapping so expected coordinates are readable by hand. */
const fixtureMapping: SilhouetteMapping = {
  width: 100,
  height: 50,
  azimuthMinDeg: 80,
  azimuthMaxDeg: 100,
  elevationMinDeg: 0,
  elevationMaxDeg: 5,
};

describe("module purity", () => {
  it("runs without a DOM (social-card build context, KTD11)", () => {
    expect(typeof document).toBe("undefined");
    expect(typeof window).toBe("undefined");
  });
});

describe("coordinate mapping", () => {
  it("maps azimuth linearly onto x", () => {
    expect(azimuthToX(fixtureMapping, 80)).toBe(0);
    expect(azimuthToX(fixtureMapping, 90)).toBe(50);
    expect(azimuthToX(fixtureMapping, 100)).toBe(100);
  });

  it("maps elevation onto y with the top of the viewBox at elevationMaxDeg", () => {
    expect(elevationToY(fixtureMapping, 0)).toBe(50);
    expect(elevationToY(fixtureMapping, 5)).toBe(0);
    expect(elevationToY(fixtureMapping, 2)).toBe(30);
  });

  it("lets track points above elevationMaxDeg map above the viewBox (clip, not clamp)", () => {
    expect(elevationToY(fixtureMapping, 10)).toBe(-50);
  });
});

describe("silhouettePathData (scenario 1)", () => {
  it("matches the fixture snapshot and closes to the bottom edge", () => {
    expect(silhouettePathData(fixtureProfile, fixtureMapping)).toBe(
      "M 0 30 L 50 40 L 100 30 L 100 50 L 0 50 Z",
    );
  });

  it("produces one absolute moveto and a closed filled shape for the real profile", () => {
    const path = silhouettePathData(horizonJson as HorizonProfile, DEFAULT_SILHOUETTE_MAPPING);
    expect(path.startsWith("M ")).toBe(true);
    expect(path.endsWith(" Z")).toBe(true);
    // "M" + 1200 ridge "L"s + 2 bottom-corner "L"s -> 1203 " L "-separated parts.
    expect(path.split(" L ").length).toBe(1203);
  });
});

describe("ridgeLinePathData", () => {
  it("follows the ridge between two azimuths, interpolated at the ends", () => {
    expect(ridgeLinePathData(fixtureProfile, fixtureMapping, 85, 95)).toBe(
      "M 25 35 L 50 40 L 75 35",
    );
  });
});

describe("sun track (scenario 2)", () => {
  const points = [
    { azimuthDeg: 82, altitudeDeg: -1 },
    { azimuthDeg: 86, altitudeDeg: 0.5 },
    { azimuthDeg: 90, altitudeDeg: 2.5 },
    { azimuthDeg: 94, altitudeDeg: 4.5 },
  ];

  it("renders sampled points as a polyline", () => {
    expect(trackPathData(points, fixtureMapping)).toBe(
      "M 10 60 L 30 45 L 50 25 L 70 5",
    );
  });

  it("returns an empty string for no points", () => {
    expect(trackPathData([], fixtureMapping)).toBe("");
  });

  it("splits the track at the ridge, sharing the boundary sample", () => {
    const { below, above } = splitTrackAtRidge(points, fixtureProfile);
    expect(below.map((p) => p.azimuthDeg)).toEqual([82, 86, 90]);
    expect(above.map((p) => p.azimuthDeg)).toEqual([90, 94]);
  });

  it("puts the whole track below when the sun never clears the ridge", () => {
    const buried = points.map((p) => ({ ...p, altitudeDeg: -5 }));
    const { below, above } = splitTrackAtRidge(buried, fixtureProfile);
    expect(below).toHaveLength(4);
    expect(above).toHaveLength(0);
  });
});

describe("KTD5 consistency: client astronomy vs published almanac (scenario 3)", () => {
  const almanac = almanacJson as Almanac;
  const profile = horizonJson as HorizonProfile;
  const observer: ObserverLocation = {
    latitude: viewpointJson.latitude,
    longitude: viewpointJson.longitude,
    elevationMeters: viewpointJson.eyeElevationM,
  };
  // A window peak, a window edge, and an out-of-window summer morning.
  const sampleDates = ["2026-03-19", "2026-09-12", "2026-06-21"];

  for (const date of sampleDates) {
    it(`agrees with the almanac within one minute on ${date}`, () => {
      const day = almanac.days.find((entry) => entry.date === date);
      expect(day?.crossingUtc).toBeTruthy();
      const crossing = findRidgeCrossing(zonedMidnightUtc(date), observer, profile);
      expect(crossing).not.toBeNull();
      const deltaMs = Math.abs(
        crossing!.time.getTime() - Date.parse(day!.crossingUtc!),
      );
      // eslint-disable-next-line no-console
      console.log(`KTD5 ${date}: client-vs-almanac delta ${deltaMs} ms`);
      expect(deltaMs).toBeLessThanOrEqual(60_000);
    });
  }
});
