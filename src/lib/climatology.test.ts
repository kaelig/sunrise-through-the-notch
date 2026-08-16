/**
 * Climatology assembly tests (R5, KTD13): the folksy share phrase never
 * overstates a rare share, the counted figures add up, the matrix mirrors the
 * mornings, and a season with no usable data refuses to become a figure.
 */

import { describe, expect, it } from "vite-plus/test";

import {
  CLIMATOLOGY_PLACEHOLDER_PREFIX,
  assembleClimatology,
  assembleSeason,
  climatologyShortLine,
  seasonForDate,
  sharePhrase,
  tierCode,
  type HistoricalWindow,
} from "./climatology.ts";

describe("seasonForDate", () => {
  it("maps first-half dates to spring, second-half to fall", () => {
    expect(seasonForDate("2026-03-28")).toBe("spring");
    expect(seasonForDate("2026-06-30")).toBe("spring");
    expect(seasonForDate("2026-09-20")).toBe("fall");
  });
});

describe("sharePhrase", () => {
  it("says common shares as small fractions", () => {
    expect(sharePhrase(0.25)).toBe("about one in four");
    expect(sharePhrase(0.5)).toBe("about one in two");
    expect(sharePhrase(2 / 3)).toBe("about two in three");
  });

  it("keeps rare shares honest instead of rounding them up", () => {
    // 5.5% must never read as "one in ten" — that would double the truth.
    expect(sharePhrase(0.055)).toBe("about one in eighteen");
    expect(sharePhrase(0.0693)).toBe("about one in fourteen");
  });

  it("falls back to a percentage when no nameable fraction is close enough", () => {
    expect(sharePhrase(0.03)).toBe("about 3% of the time");
  });
});

describe("tierCode", () => {
  it("mirrors the live verdict's tiers, with a dot for missing data", () => {
    expect(tierCode(85)).toBe("c");
    expect(tierCode(70)).toBe("c");
    expect(tierCode(55)).toBe("m");
    expect(tierCode(10)).toBe("p");
    expect(tierCode(null)).toBe(".");
  });
});

/* ------------------------------------------------------------------ */
/* Assembly                                                            */
/* ------------------------------------------------------------------ */

function windowOf(year: number, clearness: (number | null)[]): HistoricalWindow {
  return {
    year,
    mornings: clearness.map((clearnessPercent, index) => ({
      date: `${String(year)}-03-${String(11 + index).padStart(2, "0")}`,
      clearnessPercent,
    })),
  };
}

describe("assembleSeason", () => {
  const windows = [
    windowOf(2016, [85, 40, 10, null]),
    windowOf(2017, [72, 12, 12, 12]),
  ];
  const entry = assembleSeason("spring", windows);

  it("counts every tier and excludes missing mornings from the denominator", () => {
    expect(entry.stats).toEqual({
      clearMornings: 2,
      maybeMornings: 1,
      poorMornings: 4,
      countedMornings: 7,
      missingMornings: 1,
      clearShare: 0.2857,
      yearsFrom: 2016,
      yearsTo: 2017,
    });
  });

  it("writes one matrix row per year, one code per morning", () => {
    expect(entry.matrix).toEqual({
      years: [2016, 2017],
      tiers: ["cmp.", "cppp"],
    });
  });

  it("states the figures in the copy, labeled as history, never as forecast", () => {
    expect(entry.copy).toBe(
      "Late-March window mornings here have been clear about two in seven — " +
        "2 of 7 mornings, 2016–2017; another 1 could have gone either way.",
    );
    expect(entry.copy.toLowerCase()).not.toContain("forecast");
    expect(entry.copy.startsWith(CLIMATOLOGY_PLACEHOLDER_PREFIX)).toBe(false);
  });

  it("refuses to state a figure from no usable data", () => {
    expect(() => assembleSeason("fall", [windowOf(2016, [null, null])])).toThrow(
      /no fall morning/,
    );
  });
});

describe("assembleClimatology", () => {
  it("assembles both seasons with provenance and the placeholder rule intact", () => {
    const config = assembleClimatology(
      {
        spring: [windowOf(2016, [85, 10])],
        fall: [windowOf(2016, [90, 90, 20])],
      },
      new Date("2026-08-15T12:00:00.000Z"),
    );
    expect(config.generatedAt).toBe("2026-08-15T12:00:00.000Z");
    expect(config.source).toContain("open-meteo");
    expect(config.fall.copy).toContain("2 of 3 mornings");
    // The note documents the placeholder trigger without tripping it.
    expect(config._note?.startsWith(CLIMATOLOGY_PLACEHOLDER_PREFIX)).toBe(false);
  });
});

describe("climatologyShortLine", () => {
  it("compresses the stats into a grid-cell line", () => {
    const entry = assembleSeason("spring", [windowOf(2016, [85, 85, 10, 10])]);
    expect(climatologyShortLine(entry.stats!)).toBe(
      "historically clear about one in two",
    );
  });
});
