import { describe, expect, it } from "vite-plus/test";
import type { HorizonProfile } from "../src/lib/horizon.ts";
import {
  apparentElevationDeg,
  computeHorizon,
  curvatureDropM,
  DEFAULT_REFRACTION_K,
  destinationPoint,
  detectCandidates,
  EARTH_RADIUS_M,
  effectiveEarthRadiusM,
  type RayMarchParams,
  serializeCandidates,
  serializeHorizon,
  terrariumElevation,
} from "./build-horizon.ts";

const DEG = Math.PI / 180;
const VIEWPOINT_LAT = 47.70765;
const VIEWPOINT_LON = -122.22206;
const EYE_M = 92;

/** Terrarium encoder (inverse of the Tilezen decode spec) for round-trip tests. */
function terrariumEncode(elevationM: number): [number, number, number] {
  const value = Math.round((elevationM + 32768) * 256);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

/** Great-circle distance in metres on the same spherical earth as the pipeline. */
function haversineM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const p1 = lat1 * DEG;
  const p2 = lat2 * DEG;
  const dp = (lat2 - lat1) * DEG;
  const dl = (lon2 - lon1) * DEG;
  const a =
    Math.sin(dp / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

describe("terrarium decode", () => {
  it("maps the documented sea-level triple (128, 0, 0) to 0 m", () => {
    expect(terrariumElevation(128, 0, 0)).toBe(0);
  });

  it("decodes a known positive triple: 131,232,0 -> 1000 m", () => {
    // (131*256 + 232 + 0/256) - 32768 = 33768 - 32768 = 1000
    expect(terrariumElevation(131, 232, 0)).toBe(1000);
  });

  it("decodes a known negative triple: 127,156,0 -> -100 m", () => {
    expect(terrariumElevation(127, 156, 0)).toBe(-100);
  });

  it("decodes the fractional blue channel: 128,0,128 -> 0.5 m", () => {
    expect(terrariumElevation(128, 0, 128)).toBe(0.5);
  });

  it("round-trips at 0 m, negative, and fractional elevations", () => {
    for (const elevation of [0, -100, -0.25, 4392.5, 1592.25]) {
      const [r, g, b] = terrariumEncode(elevation);
      expect(terrariumElevation(r, g, b)).toBe(elevation);
    }
  });
});

describe("curvature and refraction correction", () => {
  it("uses R_eff = R/(1-k)", () => {
    expect(effectiveEarthRadiusM(0.13)).toBeCloseTo(6371000 / 0.87, 6);
    expect(DEFAULT_REFRACTION_K).toBe(0.13);
  });

  it("computes ~109 m apparent drop at 40 km (k = 0.13)", () => {
    // d^2 / (2*R_eff) = 40000^2 / (2 * 6371000/0.87) = 109.2 m
    expect(Math.abs(curvatureDropM(40000, 0.13) - 109.2)).toBeLessThan(2);
  });

  it("computes ~124 m apparent drop at the 42.6 km ridge distance", () => {
    // The plan quotes "~109 m at 42.6 km", but its own formula d^2/(2*R_eff)
    // gives 42600^2 / (2 * 6371000/0.87) = 123.9 m; 109 m is the 40 km value.
    // The formula is authoritative (KTD3), so assert its actual output.
    expect(Math.abs(curvatureDropM(42600, 0.13) - 123.9)).toBeLessThan(2);
  });

  it("matches the per-sample angular correction ~0.16 deg at 42.6 km", () => {
    const flat = apparentElevationDeg(EYE_M, EYE_M, 42600, 0);
    const corrected = apparentElevationDeg(EYE_M, EYE_M, 42600, 0.13);
    // d/(2*R_eff) at 42.6 km is ~0.167 deg (the plan's "~0.16"); with k=0
    // the pure-curvature term is ~0.192 deg, so refraction lifts ~0.025 deg.
    expect(corrected).toBeLessThan(0);
    expect(Math.abs(corrected)).toBeCloseTo(0.1667, 3);
    expect(Math.abs(flat - corrected)).toBeCloseTo(0.0249, 3);
  });
});

function makeParams(overrides: Partial<RayMarchParams> = {}): RayMarchParams {
  return {
    latitudeDeg: VIEWPOINT_LAT,
    longitudeDeg: VIEWPOINT_LON,
    eyeElevationM: EYE_M,
    azimuthStartDeg: 89,
    azimuthEndDeg: 91,
    azimuthStepDeg: 0.5,
    sampleStepM: 30,
    maxDistanceM: 80000,
    refractionK: 0.13,
    ...overrides,
  };
}

describe("ray march on synthetic terrain", () => {
  it("flat sea-level DEM yields the pure curvature dip and no candidates", () => {
    const params = makeParams();
    const { profile, maxDistancesKm } = computeHorizon(params, () => 0);

    // Analytic horizon dip for eye height h: -sqrt(2h/R_eff) radians,
    // reached at distance d* = sqrt(2*R_eff*h).
    const rEff = effectiveEarthRadiusM(params.refractionK);
    const expectedDeg =
      (Math.atan(-Math.sqrt((2 * EYE_M) / rEff)) * 180) / Math.PI;
    const expectedDistanceKm = Math.sqrt(2 * rEff * EYE_M) / 1000;

    expect(profile.elevations).toHaveLength(5);
    for (const elevation of profile.elevations) {
      expect(Math.abs(elevation - expectedDeg)).toBeLessThan(1e-3);
    }
    for (const d of maxDistancesKm) {
      expect(Math.abs(d - expectedDistanceKm)).toBeLessThan(0.05);
    }
    expect(detectCandidates(profile, maxDistancesKm)).toEqual([]);
  });

  it("ridge 1000 m above the eye at 40 km matches atan(dh/d - d/(2*R_eff)) within 0.01 deg", () => {
    const params = makeParams();
    const ridgeElevation = EYE_M + 1000;
    const elevationAt = (lat: number, lon: number): number => {
      const d = haversineM(VIEWPOINT_LAT, VIEWPOINT_LON, lat, lon);
      return d >= 39900 && d <= 40100 ? ridgeElevation : 0;
    };
    const { profile, maxDistancesKm } = computeHorizon(params, elevationAt);

    const rEff = effectiveEarthRadiusM(params.refractionK);
    const expectedDeg =
      (Math.atan(1000 / 40000 - 40000 / (2 * rEff)) * 180) / Math.PI;
    for (const elevation of profile.elevations) {
      expect(Math.abs(elevation - expectedDeg)).toBeLessThan(0.01);
    }
    for (const d of maxDistancesKm) {
      expect(Math.abs(d - 40)).toBeLessThan(0.15);
    }
  });
});

/**
 * Full-span profile with two V-shaped notches cut into a 2.0 deg ridge line:
 * notch A spans indices 200..280 (az 70..74), floor 1.0 deg at index 240 (az 72);
 * notch B spans indices 800..1000 (az 100..110), floor 0.5 deg at index 900 (az 105).
 */
function doubleNotchProfile(): HorizonProfile {
  const elevations: number[] = [];
  for (let i = 0; i <= 1200; i++) {
    let e = 2.0;
    if (i >= 200 && i <= 280) e = 2.0 - 1.0 * (1 - Math.abs(i - 240) / 40);
    if (i >= 800 && i <= 1000) e = 2.0 - 1.5 * (1 - Math.abs(i - 900) / 100);
    elevations.push(e);
  }
  return { azimuthStart: 60, azimuthStep: 0.05, elevations };
}

describe("candidate detection", () => {
  it("enumerates exactly two candidates with correct centers, widths, depths", () => {
    const profile = doubleNotchProfile();
    const distancesKm = Array.from({ length: 1201 }, () => 42.6);
    const candidates = detectCandidates(profile, distancesKm);

    expect(candidates).toHaveLength(2);
    const [a, b] = candidates;
    if (a === undefined || b === undefined) throw new Error("unreachable");

    expect(a.id).toBe("notch-072");
    expect(a.azimuthCenter).toBeCloseTo(72, 6);
    expect(a.azimuthLeft).toBeCloseTo(70, 6);
    expect(a.azimuthRight).toBeCloseTo(74, 6);
    expect(a.widthDeg).toBeCloseTo(4, 6);
    expect(a.depthDeg).toBeCloseTo(1, 6);
    expect(a.floorElevationDeg).toBeCloseTo(1, 6);
    expect(a.distanceKm).toBeCloseTo(42.6, 6);

    expect(b.id).toBe("notch-105");
    expect(b.azimuthCenter).toBeCloseTo(105, 6);
    expect(b.azimuthLeft).toBeCloseTo(100, 6);
    expect(b.azimuthRight).toBeCloseTo(110, 6);
    expect(b.widthDeg).toBeCloseTo(10, 6);
    expect(b.depthDeg).toBeCloseTo(1.5, 6);
    expect(b.floorElevationDeg).toBeCloseTo(0.5, 6);
  });

  it("enumerates nested depressions inside a wide basin (F3 selection needs all)", () => {
    // Baseline 2.0 deg; basin at 1.2 deg over indices 200..400; a deep V to
    // 0.5 at 250 and a shallower V to 0.7 at 350 cut into the basin floor.
    const elevations = Array.from({ length: 601 }, () => 2.0);
    for (let i = 200; i <= 400; i++) elevations[i] = 1.2;
    for (let i = 220; i <= 280; i++) {
      elevations[i] = 1.2 - 0.7 * (1 - Math.abs(i - 250) / 30);
    }
    for (let i = 320; i <= 380; i++) {
      elevations[i] = 1.2 - 0.5 * (1 - Math.abs(i - 350) / 30);
    }
    const profile: HorizonProfile = { azimuthStart: 60, azimuthStep: 0.05, elevations };
    const candidates = detectCandidates(
      profile,
      Array.from({ length: 601 }, () => 40),
    );

    expect(candidates).toHaveLength(2);
    const [deep, nested] = candidates;
    if (deep === undefined || nested === undefined) throw new Error("unreachable");
    // Deepest minimum claims the enclosing basin (prominence walk).
    expect(deep.azimuthCenter).toBeCloseTo(72.5, 6);
    expect(deep.depthDeg).toBeCloseTo(1.5, 6);
    expect(deep.floorElevationDeg).toBeCloseTo(0.5, 6);
    // The shallower sub-notch is still enumerated, not swallowed.
    expect(nested.azimuthCenter).toBeCloseTo(77.5, 6);
    expect(nested.depthDeg).toBeCloseTo(0.5, 6);
    expect(nested.floorElevationDeg).toBeCloseTo(0.7, 6);
  });

  it("ignores depressions shallower than 0.3 deg", () => {
    const elevations = Array.from({ length: 101 }, () => 1.0);
    for (let i = 40; i <= 60; i++) {
      elevations[i] = 1.0 - 0.29 * (1 - Math.abs(i - 50) / 10);
    }
    const profile: HorizonProfile = { azimuthStart: 60, azimuthStep: 0.05, elevations };
    expect(
      detectCandidates(profile, Array.from({ length: 101 }, () => 40)),
    ).toEqual([]);
  });
});

describe("deterministic serialization", () => {
  it("produces byte-identical JSON across two runs on identical input", () => {
    const params = makeParams();
    const run = () => {
      const { profile, maxDistancesKm } = computeHorizon(params, (lat, lon) => {
        const d = haversineM(VIEWPOINT_LAT, VIEWPOINT_LON, lat, lon);
        return 400 + 300 * Math.sin(d / 5000) + 10 * Math.cos(lat + lon);
      });
      const candidates = detectCandidates(profile, maxDistancesKm);
      return serializeHorizon(profile) + serializeCandidates(candidates);
    };
    const first = run();
    const second = run();
    expect(second).toBe(first);
  });

  it("emits rounded numbers, stable key order, and a trailing newline", () => {
    const profile: HorizonProfile = {
      azimuthStart: 60,
      azimuthStep: 0.05,
      elevations: [1.2345678901, -0.0000001, 2],
    };
    const horizonJson = serializeHorizon(profile);
    expect(horizonJson.endsWith("\n")).toBe(true);
    const parsed = JSON.parse(horizonJson) as HorizonProfile;
    expect(Object.keys(parsed)).toEqual([
      "azimuthStart",
      "azimuthStep",
      "elevations",
    ]);
    expect(parsed.elevations).toEqual([1.23457, 0, 2]);

    const candidatesJson = serializeCandidates([
      {
        id: "notch-091",
        azimuthLeft: 90.1000000004,
        azimuthRight: 92.3,
        azimuthCenter: 91.15,
        widthDeg: 2.2,
        depthDeg: 0.987654321,
        floorElevationDeg: 1.1,
        distanceKm: 42.5999999,
      },
    ]);
    expect(candidatesJson.endsWith("\n")).toBe(true);
    const parsedCandidates = JSON.parse(candidatesJson) as unknown[];
    expect(parsedCandidates).toEqual([
      {
        id: "notch-091",
        azimuthLeft: 90.1,
        azimuthRight: 92.3,
        azimuthCenter: 91.15,
        widthDeg: 2.2,
        depthDeg: 0.98765,
        floorElevationDeg: 1.1,
        distanceKm: 42.6,
      },
    ]);
  });
});

describe("destination point", () => {
  it("moving 42.6 km at bearing 91 lands ~42.6 km away on the same sphere", () => {
    const dest = destinationPoint(VIEWPOINT_LAT, VIEWPOINT_LON, 91, 42600);
    const d = haversineM(VIEWPOINT_LAT, VIEWPOINT_LON, dest.latDeg, dest.lonDeg);
    expect(Math.abs(d - 42600)).toBeLessThan(0.01);
    expect(dest.lonDeg).toBeGreaterThan(VIEWPOINT_LON);
  });
});
