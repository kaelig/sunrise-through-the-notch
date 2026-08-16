/**
 * U2 cloud visual model tests (R1, R2, R9; KTD4, KTD9).
 *
 * The scene draws clouds from nothing but this module, so everything the eye
 * will judge is pinned here: each band answers monotonically to its own layer,
 * a clear sky paints nothing, solid low overcast hides the sun outright, and a
 * half-covered sky stays visibly brighter than a solid one (KTD9 — the reason
 * attenuation reads the raw sample instead of the capped obscuration).
 */

import { describe, expect, it } from "vite-plus/test";

import { SKY_KEYFRAMES, skyStopsAt } from "./sky-palette.ts";
import type { CloudSample } from "./weather.ts";
import {
  CLOUD_ALPHA_CAPS,
  CLOUD_BAND_IDS,
  CLOUD_BAND_REACH,
  CLOUD_BAND_SLOTS,
  CLOUD_PUFF_SEED,
  cloudBands,
  cloudCoverage,
  cloudPuffs,
  ridgeObscuration,
  sheetOpacity,
  starTransmittance,
  sunTransmittance,
  visiblePuffCount,
  type CloudBandId,
} from "./cloud-sky.ts";

function sample(lowPercent: number, midPercent: number, highPercent: number): CloudSample {
  return { lowPercent, midPercent, highPercent };
}

const CLEAR = sample(0, 0, 0);
const SOLID = sample(100, 100, 100);

/** The stops the scene would hand in at full daylight — the brightest sky. */
const DAY_STOPS = skyStopsAt(6);

const SWEEP = [0, 5, 12, 25, 40, 55, 70, 85, 95, 100];

/** Puts `percent` on one layer and holds the other two at `others`. */
function onLayer(id: CloudBandId, percent: number, others = 30): CloudSample {
  return {
    lowPercent: id === "low" ? percent : others,
    midPercent: id === "mid" ? percent : others,
    highPercent: id === "high" ? percent : others,
  };
}

function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

describe("cloudBands (R1, KTD4)", () => {
  describe("each band answers monotonically to its own layer", () => {
    it.for(CLOUD_BAND_IDS)("%s band coverage and opacity never fall", (id) => {
      let lastCoverage = -1;
      let lastOpacity = -1;
      for (const percent of SWEEP) {
        const band = cloudBands(onLayer(id, percent), DAY_STOPS)[id];
        expect(band.coverage).toBeGreaterThanOrEqual(lastCoverage);
        expect(band.opacity).toBeGreaterThanOrEqual(lastOpacity);
        lastCoverage = band.coverage;
        lastOpacity = band.opacity;
      }
      // and the sweep actually moved, so the check is not vacuous
      expect(lastCoverage).toBeGreaterThan(0.5);
      expect(lastOpacity).toBeGreaterThan(0);
    });
  });

  it("paints nothing under a clear sky", () => {
    const bands = cloudBands(CLEAR, DAY_STOPS);
    for (const id of CLOUD_BAND_IDS) {
      expect(bands[id].coverage).toBe(0);
      expect(bands[id].opacity).toBe(0);
    }
  });

  it("takes the low bank to its alpha cap under solid low overcast", () => {
    const bands = cloudBands(sample(100, 0, 0), DAY_STOPS);
    expect(bands.low.coverage).toBe(1);
    expect(bands.low.opacity).toBeCloseTo(CLOUD_ALPHA_CAPS.low, 5);
    // the other bands stay empty: a low deck is not a cirrus veil
    expect(bands.high.opacity).toBe(0);
    expect(bands.mid.opacity).toBe(0);
  });

  it("never lets any band exceed its exported alpha cap", () => {
    const samples = [CLEAR, SOLID, sample(60, 90, 40), sample(100, 100, 0)];
    for (const stops of [DAY_STOPS, skyStopsAt(-12), skyStopsAt(-0.9)]) {
      for (const each of samples) {
        const bands = cloudBands(each, stops);
        for (const id of CLOUD_BAND_IDS) {
          expect(bands[id].opacity).toBeLessThanOrEqual(CLOUD_ALPHA_CAPS[id]);
          expect(bands[id].coverage).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  describe("tints stay cool and stay inside the live palette (KTD4)", () => {
    it.for(SKY_KEYFRAMES.map((frame) => [frame.altitude, frame.stops] as const))(
      "at altitude %s",
      ([, stops]) => {
        const cool = stops.slice(0, 4).map(channels);
        const maxCoolRed = Math.max(...cool.map(([r]) => r));
        const all = stops.map(channels);
        const bands = cloudBands(SOLID, stops);
        for (const id of CLOUD_BAND_IDS) {
          const [r, g, b] = channels(bands[id].tint);
          // mixed from the supplied stops, not invented
          for (const [i, value] of [r, g, b].entries()) {
            const column = all.map((stop) => stop[i] ?? 0);
            expect(value).toBeGreaterThanOrEqual(Math.min(...column));
            expect(value).toBeLessThanOrEqual(Math.max(...column));
          }
          // cool only: never warmer than the cool stops it was mixed from,
          // and never a colour whose red outruns its blue
          expect(r).toBeLessThanOrEqual(maxCoolRed);
          expect(b).toBeGreaterThan(r);
          expect(b).toBeGreaterThanOrEqual(g);
        }
      },
    );
  });

  it("keeps the band slots ordered and disjoint", () => {
    // The contrast guard checks each band alone against the sky behind it.
    // That is only sound because two bands can never paint the same pixel.
    const slots = CLOUD_BAND_IDS.map((id) => CLOUD_BAND_SLOTS[id]);
    expect(slots[0]?.top).toBe(0);
    expect(slots[slots.length - 1]?.bottom).toBe(1);
    for (const slot of slots) {
      expect(slot.bottom).toBeGreaterThan(slot.top);
    }
    for (let i = 1; i < slots.length; i += 1) {
      expect(slots[i]?.top).toBeGreaterThanOrEqual(slots[i - 1]?.bottom ?? 0);
    }
  });

  it("reaches only the sky stops its slot actually covers", () => {
    for (const id of CLOUD_BAND_IDS) {
      const reach = CLOUD_BAND_REACH[id];
      const slot = CLOUD_BAND_SLOTS[id];
      expect(reach.length).toBeGreaterThan(0);
      for (const index of reach) {
        expect(index).toBeGreaterThanOrEqual(0);
        expect(index).toBeLessThanOrEqual(4);
      }
      // the stop sitting at the slot's midpoint has to be in there
      const mid = Math.round(((slot.top + slot.bottom) / 2) * 4);
      expect(reach).toContain(mid);
    }
  });
});

describe("cloudCoverage (R1)", () => {
  it("is the same coverage the bands paint, for any sky", () => {
    // The scene reads coverage without any stops to hand — it decides how many
    // puffs a deck draws between frames. That reading has to be the band's own.
    const samples = [
      CLEAR,
      SOLID,
      sample(60, 90, 40),
      sample(100, 100, 0),
      ...SWEEP.flatMap((percent) =>
        CLOUD_BAND_IDS.map((id) => onLayer(id, percent)),
      ),
    ];
    for (const each of samples) {
      const cover = cloudCoverage(each);
      for (const stops of [DAY_STOPS, skyStopsAt(-12)]) {
        for (const id of CLOUD_BAND_IDS) {
          expect(cover[id]).toBe(cloudBands(each, stops)[id].coverage);
        }
      }
    }
  });

  it("clamps a nonsense percentage the way the bands do", () => {
    expect(cloudCoverage(sample(-20, 150, 50))).toStrictEqual({
      low: 0,
      mid: 1,
      high: 0.5,
    });
  });
});

describe("sunTransmittance (R2, KTD9)", () => {
  it("is fully open under a clear sky", () => {
    expect(sunTransmittance(CLEAR)).toBeCloseTo(1, 6);
  });

  it("hides the sun under solid low overcast", () => {
    expect(sunTransmittance(sample(100, 0, 0))).toBeCloseTo(0, 6);
    expect(sunTransmittance(SOLID)).toBeCloseTo(0, 6);
  });

  it("leaves a half-covered sky measurably brighter than a solid one", () => {
    // KTD9: min(100, low + mid + 0.5 * high) reads 100 for BOTH of these, so
    // an obscuration-driven model would extinguish the sun on a 50/50 sky.
    const half = sunTransmittance(sample(50, 50, 0));
    const solid = sunTransmittance(sample(100, 100, 0));
    expect(half).toBeGreaterThan(solid + 0.2);
    expect(half).toBeGreaterThan(0.15);
  });

  it("falls with every layer and never leaves 0..1", () => {
    for (const id of CLOUD_BAND_IDS) {
      let last = Infinity;
      for (const percent of SWEEP) {
        const t = sunTransmittance(onLayer(id, percent, 20));
        expect(t).toBeLessThanOrEqual(last);
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThanOrEqual(1);
        last = t;
      }
      expect(last).toBeLessThan(1);
    }
  });

  it("dims a thin cirrus veil far less than a low deck", () => {
    expect(sunTransmittance(sample(0, 0, 100))).toBeGreaterThan(
      sunTransmittance(sample(100, 0, 0)),
    );
    expect(sunTransmittance(sample(0, 0, 100))).toBeGreaterThan(
      sunTransmittance(sample(0, 100, 0)),
    );
  });
});

describe("starTransmittance (R2)", () => {
  it("leaves the star field undimmed under a clear sky", () => {
    expect(starTransmittance(CLEAR)).toBeCloseTo(1, 6);
  });

  it("puts the stars out under solid overcast", () => {
    expect(starTransmittance(SOLID)).toBeCloseTo(0, 6);
    expect(starTransmittance(sample(100, 0, 0))).toBeCloseTo(0, 6);
  });

  it("falls with every layer", () => {
    for (const id of CLOUD_BAND_IDS) {
      let last = Infinity;
      for (const percent of SWEEP) {
        const t = starTransmittance(onLayer(id, percent, 20));
        expect(t).toBeLessThanOrEqual(last);
        expect(t).toBeGreaterThanOrEqual(0);
        last = t;
      }
      expect(last).toBeLessThan(1);
    }
  });

  it("washes stars out faster than it hides the sun under high cirrus", () => {
    const veil = sample(0, 0, 80);
    expect(starTransmittance(veil)).toBeLessThan(sunTransmittance(veil));
  });
});

describe("cloudPuffs (KTD4)", () => {
  it("is deterministic for a fixed seed", () => {
    expect(cloudPuffs(4242)).toStrictEqual(cloudPuffs(4242));
    expect(cloudPuffs()).toStrictEqual(cloudPuffs(CLOUD_PUFF_SEED));
  });

  it("draws a different field for a different seed", () => {
    expect(cloudPuffs(1)).not.toStrictEqual(cloudPuffs(2));
  });

  it("emits normalised centres and positive radii for every band", () => {
    const field = cloudPuffs();
    for (const id of CLOUD_BAND_IDS) {
      const puffs = field[id];
      expect(puffs.length).toBeGreaterThan(4);
      for (const puff of puffs) {
        expect(puff.x).toBeGreaterThanOrEqual(0);
        expect(puff.x).toBeLessThanOrEqual(1);
        expect(puff.y).toBeGreaterThanOrEqual(0);
        expect(puff.y).toBeLessThanOrEqual(1);
        expect(puff.r).toBeGreaterThan(0);
        expect(puff.r).toBeLessThanOrEqual(1);
        expect(puff.stretch).toBeGreaterThanOrEqual(1);
        expect(puff.weight).toBeGreaterThan(0);
        expect(puff.weight).toBeLessThanOrEqual(1);
        expect(puff.drift).toBeGreaterThan(0);
      }
    }
  });

  it("gives each band its own character (R1)", () => {
    const field = cloudPuffs();
    const meanR = (id: CloudBandId): number =>
      field[id].reduce((sum, p) => sum + p.r, 0) / field[id].length;
    const meanStretch = (id: CloudBandId): number =>
      field[id].reduce((sum, p) => sum + p.stretch, 0) / field[id].length;
    // a low bank is built from bigger masses than a cirrus veil
    expect(meanR("low")).toBeGreaterThan(meanR("mid"));
    expect(meanR("mid")).toBeGreaterThan(meanR("high"));
    // and the veil is the streakiest thing in the sky
    expect(meanStretch("high")).toBeGreaterThan(meanStretch("mid"));
  });

  it("reveals puffs in proportion to coverage", () => {
    const total = cloudPuffs().mid.length;
    expect(visiblePuffCount(0, total)).toBe(0);
    expect(visiblePuffCount(1, total)).toBe(total);
    expect(visiblePuffCount(0.5, total)).toBe(Math.round(total / 2));
    expect(visiblePuffCount(-1, total)).toBe(0);
    expect(visiblePuffCount(2, total)).toBe(total);
  });
});

describe("ridgeObscuration (R1: cover swallows the far ridge)", () => {
  it("leaves a clear morning's ridge alone and erases an overcast one's", () => {
    expect(ridgeObscuration(CLEAR)).toBe(0);
    expect(ridgeObscuration(SOLID)).toBe(1);
    // The real overcast preset: the range effectively does not exist.
    expect(ridgeObscuration(sample(95, 70, 40))).toBeGreaterThan(0.95);
  });

  it("weights the low deck hardest — stratus sits in the sightline", () => {
    const low = ridgeObscuration(sample(60, 0, 0));
    const mid = ridgeObscuration(sample(0, 60, 0));
    const high = ridgeObscuration(sample(0, 0, 60));
    expect(low).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(high);
    // A cirrus veil alone barely touches the ridge.
    expect(high).toBeLessThan(0.1);
  });

  it("grows monotonically with every layer", () => {
    for (const id of CLOUD_BAND_IDS) {
      let previous = -1;
      for (const percent of SWEEP) {
        const value = ridgeObscuration(onLayer(id, percent));
        expect(value).toBeGreaterThanOrEqual(previous);
        previous = value;
      }
    }
  });
});

describe("sheetOpacity (R1: heavy cover closes into a sheet)", () => {
  it("keeps scattered cover as puffs and closes overcast edge to edge", () => {
    expect(sheetOpacity(0)).toBe(0);
    expect(sheetOpacity(0.55)).toBe(0);
    expect(sheetOpacity(0.95)).toBe(1);
    expect(sheetOpacity(1)).toBe(1);
  });

  it("ramps smoothly and monotonically between", () => {
    let previous = -1;
    for (let cover = 0; cover <= 1.001; cover += 0.05) {
      const value = sheetOpacity(cover);
      expect(value).toBeGreaterThanOrEqual(previous);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
      previous = value;
    }
  });
});
