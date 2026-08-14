import { describe, expect, it } from "vite-plus/test";

import fixture from "../../tests/fixtures/noaa-reference.json";
import {
  SOLAR_SEMIDIAMETER_DEG,
  findRidgeCrossing,
  flatHorizonSunrise,
  sunPathForDate,
  sunPosition,
  type ObserverLocation,
} from "./astronomy.ts";
import type { HorizonProfile } from "./horizon.ts";

const viewpoint: ObserverLocation = fixture.viewpoint;

const MINUTE_MS = 60_000;

/** Local midnight (UTC-8 standard time) on a YYYY-MM-DD date, as a UTC instant. */
function localMidnightUtc(isoDate: string): Date {
  return new Date(`${isoDate}T08:00:00Z`);
}

/**
 * Sun's altitude rate in degrees per minute around instant t, measured
 * numerically from sunPosition at t ± 10 minutes.
 */
function altitudeRatePerMinute(t: Date, observer: ObserverLocation): number {
  const before = sunPosition(new Date(t.getTime() - 10 * MINUTE_MS), observer);
  const after = sunPosition(new Date(t.getTime() + 10 * MINUTE_MS), observer);
  return (after.altitudeDeg - before.altitudeDeg) / 20;
}

function uniformRidge(elevationDeg: number): HorizonProfile {
  return {
    azimuthStart: 0,
    azimuthStep: 1,
    elevations: Array.from({ length: 361 }, () => elevationDeg),
  };
}

describe("sunPosition vs USNO celnav reference (R12)", () => {
  for (const ref of fixture.sunPositions) {
    it(`matches USNO within 0.2° at ${ref.label} (${ref.utc})`, () => {
      const t = new Date(ref.utc);
      const airless = sunPosition(t, viewpoint, "none");
      expect(Math.abs(airless.azimuthDeg - ref.azimuthDeg)).toBeLessThan(0.2);
      expect(
        Math.abs(airless.altitudeDeg - ref.unrefractedAltitudeDeg),
      ).toBeLessThan(0.2);

      // Refracted (apparent) altitude must sit above the airless altitude by
      // roughly USNO's refraction magnitude at that altitude.
      const apparent = sunPosition(t, viewpoint);
      expect(apparent.azimuthDeg).toBeCloseTo(airless.azimuthDeg, 6);
      const refractionDeg = apparent.altitudeDeg - airless.altitudeDeg;
      expect(refractionDeg).toBeGreaterThan(0);
      expect(
        Math.abs(refractionDeg - Math.abs(ref.usnoRefractionDeg)),
      ).toBeLessThan(0.05);
    });
  }

  it("is pure: identical inputs give identical outputs", () => {
    const t = new Date("2026-03-20T18:00:00Z");
    expect(sunPosition(t, viewpoint)).toEqual(sunPosition(t, viewpoint));
  });
});

describe("flatHorizonSunrise vs USNO rise times", () => {
  for (const ref of fixture.flatSunrise) {
    it(`matches USNO within ±1 minute on ${ref.date}`, () => {
      const rise = flatHorizonSunrise(localMidnightUtc(ref.date), viewpoint);
      expect(rise).not.toBeNull();
      const diffMs = Math.abs(rise!.getTime() - new Date(ref.utc).getTime());
      expect(diffMs).toBeLessThanOrEqual(MINUTE_MS);
    });
  }
});

describe("findRidgeCrossing", () => {
  it("lags flat sunrise by θ / altitude-rate for a uniform 2° ridge", () => {
    const ridge = uniformRidge(2);
    for (const ref of fixture.flatSunrise) {
      const start = localMidnightUtc(ref.date);
      const rise = flatHorizonSunrise(start, viewpoint)!;
      const ratePerMinute = altitudeRatePerMinute(rise, viewpoint);
      const predictedLagMinutes = 2 / ratePerMinute;

      const crossing = findRidgeCrossing(start, viewpoint, ridge);
      expect(crossing).not.toBeNull();
      const actualLagMinutes =
        (crossing!.time.getTime() - rise.getTime()) / MINUTE_MS;
      expect(Math.abs(actualLagMinutes - predictedLagMinutes)).toBeLessThan(2);

      // The reported geometry must be self-consistent: upper-limb altitude
      // meets the ridge line at the crossing azimuth.
      expect(crossing!.limbAltitudeDeg).toBeCloseTo(2, 2);
      const centerAtCrossing = sunPosition(crossing!.time, viewpoint);
      expect(crossing!.azimuthDeg).toBeCloseTo(centerAtCrossing.azimuthDeg, 4);
      expect(crossing!.limbAltitudeDeg).toBeCloseTo(
        centerAtCrossing.altitudeDeg + SOLAR_SEMIDIAMETER_DEG,
        4,
      );
    }
  });

  it("upper limb leads the disc-center crossing by ~0.267° / altitude-rate", () => {
    const ridge = uniformRidge(2);
    const start = localMidnightUtc("2026-03-20");

    const upper = findRidgeCrossing(start, viewpoint, ridge);
    const center = findRidgeCrossing(start, viewpoint, ridge, {
      limb: "center",
    });
    expect(upper).not.toBeNull();
    expect(center).not.toBeNull();

    const leadMinutes =
      (center!.time.getTime() - upper!.time.getTime()) / MINUTE_MS;
    expect(leadMinutes).toBeGreaterThan(0);

    const ratePerMinute = altitudeRatePerMinute(upper!.time, viewpoint);
    const predictedLeadMinutes = SOLAR_SEMIDIAMETER_DEG / ratePerMinute;
    expect(Math.abs(leadMinutes - predictedLeadMinutes)).toBeLessThan(0.5);
  });

  it("returns null when the ridge is higher than the sun ever climbs", () => {
    // On the December solstice the sun tops out near 19° at this latitude.
    const crossing = findRidgeCrossing(
      localMidnightUtc("2026-12-21"),
      viewpoint,
      uniformRidge(45),
    );
    expect(crossing).toBeNull();
  });

  it("steps cleanly across the March 2026 DST change in America/Los_Angeles", () => {
    // DST began 2026-03-08 at 02:00 local. Wall-clock formatting of the
    // crossings must show exactly the one-hour clock change and nothing else.
    const ridge = uniformRidge(2);
    const days = ["2026-03-07", "2026-03-08", "2026-03-09"];
    const crossings = days.map(
      (d) => findRidgeCrossing(localMidnightUtc(d), viewpoint, ridge)!,
    );
    for (const crossing of crossings) expect(crossing).not.toBeNull();

    // UTC instants stay ~24 h apart: no discontinuity in the actual event.
    for (let i = 1; i < crossings.length; i++) {
      const gapMinutes =
        (crossings[i]!.time.getTime() - crossings[i - 1]!.time.getTime()) /
        MINUTE_MS;
      expect(Math.abs(gapMinutes - 24 * 60)).toBeLessThan(5);
    }

    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZoneName: "short",
    });
    const wall = crossings.map((c) => {
      const parts = formatter.formatToParts(c.time);
      const get = (type: string): string =>
        parts.find((p) => p.type === type)?.value ?? "";
      return {
        minutes: Number(get("hour")) * 60 + Number(get("minute")),
        zone: get("timeZoneName"),
      };
    });

    expect(wall[0]!.zone).toBe("PST");
    expect(wall[1]!.zone).toBe("PDT");
    expect(wall[2]!.zone).toBe("PDT");

    // Mar 7 → Mar 8: clock springs forward one hour, sunrise itself drifts
    // only a couple of minutes earlier, so wall clock jumps by ~+58 minutes.
    const jump = wall[1]!.minutes - wall[0]!.minutes;
    expect(jump).toBeGreaterThan(50);
    expect(jump).toBeLessThan(70);

    // Mar 8 → Mar 9: no clock change, just the normal small daily drift.
    const drift = wall[2]!.minutes - wall[1]!.minutes;
    expect(Math.abs(drift)).toBeLessThan(8);
  });
});

describe("sunPathForDate", () => {
  it("samples from before sunrise through mid-morning at a fixed cadence", () => {
    const start = localMidnightUtc("2026-03-20");
    const rise = flatHorizonSunrise(start, viewpoint)!;
    const path = sunPathForDate(start, viewpoint);

    expect(path.length).toBeGreaterThan(10);
    expect(path[0]!.time.getTime()).toBeLessThan(rise.getTime());
    expect(path.at(-1)!.time.getTime()).toBeGreaterThan(
      rise.getTime() + 3 * 60 * MINUTE_MS,
    );

    // Strictly increasing timestamps at a uniform cadence.
    const step = path[1]!.time.getTime() - path[0]!.time.getTime();
    expect(step).toBeGreaterThan(0);
    for (let i = 1; i < path.length; i++) {
      expect(path[i]!.time.getTime() - path[i - 1]!.time.getTime()).toBe(step);
    }

    // Morning sun at this latitude: altitude climbs, azimuth swings south.
    expect(path[0]!.altitudeDeg).toBeLessThan(0);
    expect(path.at(-1)!.altitudeDeg).toBeGreaterThan(20);
    for (let i = 1; i < path.length; i++) {
      expect(path[i]!.azimuthDeg).toBeGreaterThan(path[i - 1]!.azimuthDeg);
    }
  });
});
