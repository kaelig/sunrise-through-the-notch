/**
 * Climatology build helpers (R5): the year range covers complete past years
 * only, the scan spans re-find each historical window from synthetic
 * astronomy, and archive gaps become missing mornings — never zeros.
 */

import { describe, expect, it } from "vite-plus/test";

import type { CrossingSupplier } from "../src/lib/almanac.ts";
import type { SightlineForecast } from "../src/lib/weather.ts";
import {
  CLIMATOLOGY_SPAN_YEARS,
  morningsFromForecast,
  scanSpanForYear,
  windowCrossingsForYear,
  yearsToCount,
} from "./build-climatology.ts";

describe("yearsToCount", () => {
  it("counts the ten complete years before the current one", () => {
    const years = yearsToCount(2026);
    expect(years).toHaveLength(CLIMATOLOGY_SPAN_YEARS);
    expect(years[0]).toBe(2016);
    expect(years[years.length - 1]).toBe(2025);
  });
});

describe("scanSpanForYear", () => {
  it("brackets each season's windows with margin on both sides", () => {
    expect(scanSpanForYear(2019, "spring")).toEqual({
      start: "2019-02-25",
      end: "2019-04-15",
    });
    expect(scanSpanForYear(2019, "fall")).toEqual({
      start: "2019-08-28",
      end: "2019-10-20",
    });
  });
});

describe("windowCrossingsForYear", () => {
  const notch = { azimuthLeft: 85, azimuthRight: 95, azimuthCenter: 90 };

  /** Synthetic astronomy: aligned (in the notch) only March 12–18. */
  const crossingFor: CrossingSupplier = (date) => ({
    crossingUtc: `${date}T14:00:00.000Z`,
    azimuthDeg: date >= "2019-03-12" && date <= "2019-03-18" ? 90 : 130,
  });

  it("re-derives the year's window and keeps each morning's crossing", () => {
    const crossings = windowCrossingsForYear(2019, "spring", crossingFor, notch);
    expect(crossings.map((c) => c.date)).toEqual([
      "2019-03-12",
      "2019-03-13",
      "2019-03-14",
      "2019-03-15",
      "2019-03-16",
      "2019-03-17",
      "2019-03-18",
    ]);
    expect(crossings[0]?.crossingUtc).toBe("2019-03-12T14:00:00.000Z");
  });

  it("returns nothing when no morning clears the window threshold", () => {
    const never: CrossingSupplier = (date) => ({
      crossingUtc: `${date}T14:00:00.000Z`,
      azimuthDeg: 130,
    });
    expect(windowCrossingsForYear(2019, "spring", never, notch)).toEqual([]);
  });
});

describe("morningsFromForecast", () => {
  const HOUR_MS = 3_600_000;
  const start = Date.parse("2019-03-12T00:00:00.000Z");

  function series(pointId: "viewpoint" | "midpoint" | "ridge", cover: number) {
    const hours = 24 * 8;
    return {
      pointId,
      timesMs: Array.from({ length: hours }, (_, i) => start + i * HOUR_MS),
      low: Array.from({ length: hours }, () => cover),
      mid: Array.from({ length: hours }, () => 0),
      high: Array.from({ length: hours }, () => 0),
    };
  }

  const crossings = [
    { date: "2019-03-12", crossingUtc: "2019-03-12T14:00:00.000Z" },
    { date: "2019-03-13", crossingUtc: null },
  ];

  it("scores each crossing against the archive, worst point deciding", () => {
    const forecast: SightlineForecast = {
      status: "ok",
      points: {
        viewpoint: series("viewpoint", 5),
        midpoint: series("midpoint", 60),
        ridge: series("ridge", 10),
      },
    };
    const mornings = morningsFromForecast(crossings, forecast);
    expect(mornings).toEqual([
      { date: "2019-03-12", clearnessPercent: 40 },
      // No crossing published: a missing morning, never a fabricated zero.
      { date: "2019-03-13", clearnessPercent: null },
    ]);
  });

  it("treats a partial sightline as missing — the denominators must match", () => {
    const forecast: SightlineForecast = {
      status: "partial",
      points: { viewpoint: series("viewpoint", 0) },
    };
    const mornings = morningsFromForecast(crossings, forecast);
    expect(mornings.every((m) => m.clearnessPercent === null)).toBe(true);
  });
});
