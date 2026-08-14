import { describe, expect, it } from "vite-plus/test";

import {
  MINIMUM_NOTCH_WIDTH_DEG,
  MINIMUM_WINDOW_MORNINGS,
  WINDOW_SCORE_THRESHOLD,
  alignmentScore,
  checkNotchWidth,
  deriveWindows,
  findUndersizedWindows,
  maxAdjacentAzimuthDrift,
  roundScore,
  type NotchGeometry,
  type ScoredDay,
} from "./scoring.ts";

/** Symmetric 10°-wide notch centered on due east. */
const symmetric: NotchGeometry = {
  azimuthLeft: 85,
  azimuthRight: 95,
  azimuthCenter: 90,
};

function days(scores: readonly number[], start = 1): ScoredDay[] {
  return scores.map((score, index) => ({
    date: `2026-01-${String(start + index).padStart(2, "0")}`,
    score,
  }));
}

describe("alignmentScore (KTD6, R3)", () => {
  it("is exactly 100 at the notch center", () => {
    expect(alignmentScore(90, symmetric)).toBe(100);
  });

  it("is exactly 0 at each shoulder", () => {
    expect(alignmentScore(85, symmetric)).toBe(0);
    expect(alignmentScore(95, symmetric)).toBe(0);
  });

  it("falls off linearly between center and shoulders", () => {
    // half-width is 5°, so each degree off center costs 20 points.
    expect(alignmentScore(88.75, symmetric)).toBeCloseTo(75, 10);
    expect(alignmentScore(87.5, symmetric)).toBeCloseTo(50, 10);
    expect(alignmentScore(86.25, symmetric)).toBeCloseTo(25, 10);
    expect(alignmentScore(91.25, symmetric)).toBeCloseTo(75, 10);
    expect(alignmentScore(92.5, symmetric)).toBeCloseTo(50, 10);
    expect(alignmentScore(93.75, symmetric)).toBeCloseTo(25, 10);
  });

  it("is 0 outside the notch, however far outside", () => {
    expect(alignmentScore(84.99, symmetric)).toBe(0);
    expect(alignmentScore(95.01, symmetric)).toBe(0);
    expect(alignmentScore(60, symmetric)).toBe(0);
    expect(alignmentScore(120, symmetric)).toBe(0);
  });

  it("never goes negative when the deepest point is off the midpoint", () => {
    // data/candidates.json notch-091: center sits well left of the midpoint,
    // so the raw formula would go negative near the right shoulder.
    const lopsided: NotchGeometry = {
      azimuthLeft: 80.95,
      azimuthRight: 104.4,
      azimuthCenter: 90.65,
    };
    expect(alignmentScore(104.4, lopsided)).toBe(0);
    expect(alignmentScore(103, lopsided)).toBe(0);
    expect(alignmentScore(90.65, lopsided)).toBe(100);
  });

  it("treats a missing crossing azimuth as score 0", () => {
    expect(alignmentScore(null, symmetric)).toBe(0);
  });

  it("rounds for storage without touching the exact function", () => {
    expect(roundScore(66.666666)).toBe(66.67);
    expect(roundScore(100)).toBe(100);
    expect(roundScore(0)).toBe(0);
  });
});

describe("deriveWindows (KTD6 threshold)", () => {
  it("uses a threshold of 50", () => {
    expect(WINDOW_SCORE_THRESHOLD).toBe(50);
  });

  it("includes a day scoring exactly 50 and excludes 49.99", () => {
    const windows = deriveWindows(days([0, 50, 60, 49.99, 0]));
    expect(windows).toHaveLength(1);
    expect(windows[0]!.firstDate).toBe("2026-01-02");
    expect(windows[0]!.lastDate).toBe("2026-01-03");
    expect(windows[0]!.dayCount).toBe(2);
  });

  it("splits contiguity when a sub-threshold day interrupts the run", () => {
    const windows = deriveWindows(days([60, 70, 49.99, 80, 90]));
    expect(windows).toHaveLength(2);
    expect(windows[0]!.firstDate).toBe("2026-01-01");
    expect(windows[0]!.lastDate).toBe("2026-01-02");
    expect(windows[1]!.firstDate).toBe("2026-01-04");
    expect(windows[1]!.lastDate).toBe("2026-01-05");
  });

  it("records the peak day and score, earliest day winning ties", () => {
    const windows = deriveWindows(days([50, 99, 99, 60]));
    expect(windows).toHaveLength(1);
    expect(windows[0]!.peakDate).toBe("2026-01-02");
    expect(windows[0]!.peakScore).toBe(99);
  });

  it("ids a window from its first morning", () => {
    const windows = deriveWindows(days([0, 80]));
    expect(windows[0]!.id).toBe("w-2026-01-02");
  });

  it("closes a window that runs to the last day of the span", () => {
    const windows = deriveWindows(days([0, 55, 65]));
    expect(windows).toHaveLength(1);
    expect(windows[0]!.lastDate).toBe("2026-01-03");
  });

  it("returns no windows when nothing reaches the threshold", () => {
    expect(deriveWindows(days([0, 10, 49.99]))).toEqual([]);
  });
});

describe("loud checks (Dependencies assumption)", () => {
  it("flags a notch narrower than 1.2°", () => {
    expect(MINIMUM_NOTCH_WIDTH_DEG).toBe(1.2);
    const check = checkNotchWidth(0.9, 0.55);
    expect(check.narrow).toBe(true);
    expect(check.widthDeg).toBe(0.9);
    expect(check.maxDailyDriftDeg).toBe(0.55);
    expect(check.message).toContain("0.90");
  });

  it("passes a notch comfortably wider than the daily drift", () => {
    const check = checkNotchWidth(23.45, 0.6);
    expect(check.narrow).toBe(false);
    expect(check.narrowerThanTwoDaysDrift).toBe(false);
  });

  it("flags a notch that spans less than two days of drift even above 1.2°", () => {
    const check = checkNotchWidth(1.4, 0.9);
    expect(check.narrow).toBe(false);
    expect(check.narrowerThanTwoDaysDrift).toBe(true);
  });

  it("finds windows with fewer than two mornings", () => {
    expect(MINIMUM_WINDOW_MORNINGS).toBe(2);
    const windows = deriveWindows(days([80, 0, 60, 70]));
    const undersized = findUndersizedWindows(windows);
    expect(undersized).toHaveLength(1);
    expect(undersized[0]!.firstDate).toBe("2026-01-01");
  });

  it("measures the largest day-to-day azimuth drift, skipping gaps", () => {
    expect(maxAdjacentAzimuthDrift([90, 90.5, 91.2, null, 95])).toBeCloseTo(0.7, 10);
    expect(maxAdjacentAzimuthDrift([])).toBe(0);
    expect(maxAdjacentAzimuthDrift([90])).toBe(0);
  });
});
