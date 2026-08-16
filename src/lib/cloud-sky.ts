/**
 * The cloud visual model (R1, R2, R9; KTD4, KTD9).
 *
 * Everything the scene needs to paint weather, derived from one CloudSample
 * and the sky stops the scene is already painting this frame. Pure: no DOM, no
 * clock, no Math.random — the puff field comes off a seeded LCG, the same
 * trick the star field uses, so a resize costs nothing and a screenshot taken
 * twice looks the same twice.
 *
 * Three ideas hold this module together.
 *
 * KTD4 — the clouds borrow the sky's own colour. Every tint is `mixHex` over
 * the LIVE stops the caller hands in, drawn only from the cool ones (s0–s3);
 * the warm horizon stop is never a source, because warmth belongs to the sun
 * (DESIGN.md, The Sun Owns the Warmth Rule). There are no outlines and no
 * white fills: a band is soft-edged radial gradients over the centres and
 * radii in `cloudPuffs`, and its alpha is bounded by CLOUD_ALPHA_CAPS.
 *
 * KTD9 — attenuation reads the RAW layers, never `obscurationPercent`. That
 * figure caps at `min(100, low + mid + 0.5 * high)`, which reads 100 for a
 * 50/50 sky and for a solid 100/100 one alike; driving the sun off it would
 * extinguish the sun under a half-covered morning. A transmittance product
 * over the raw layers keeps partly-cloudy and overcast apart.
 *
 * R9 — the alpha caps are not a taste call. tests/contrast-tokens.test.ts
 * composites each band at its cap over every sky stop it can sit against and
 * re-checks the ink. A cap that fails there is lowered here.
 */

import { lcg } from "./rng.ts";
import { mixHex } from "./sky-palette.ts";
import type { CloudSample } from "./weather.ts";

export type CloudBandId = "high" | "mid" | "low";

/** Zenith first, ridge last — also the paint order. */
export const CLOUD_BAND_IDS: readonly CloudBandId[] = ["high", "mid", "low"];

/** A band's slice of the sky: 0 is the viewport top, 1 is the ridge line. */
export interface CloudSlot {
  top: number;
  bottom: number;
}

/**
 * The three slots, abutting and disjoint. Disjoint is load-bearing: it is why
 * the contrast guard can check one band at a time, because no pixel of sky
 * ever carries two of them.
 */
export const CLOUD_BAND_SLOTS: Readonly<Record<CloudBandId, CloudSlot>> = {
  high: { top: 0, bottom: 0.34 },
  mid: { top: 0.34, bottom: 0.68 },
  low: { top: 0.68, bottom: 1 },
};

/** The five stops sit at 0, ¼, ½, ¾ and 1 of the gradient. */
function reachFor(slot: CloudSlot): readonly number[] {
  const first = Math.max(0, Math.floor(slot.top * 4));
  const last = Math.min(4, Math.ceil(slot.bottom * 4));
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** Sky-stop indices a slot can sit against, blends at its edges included. */
export const CLOUD_BAND_REACH: Readonly<Record<CloudBandId, readonly number[]>> = {
  high: reachFor(CLOUD_BAND_SLOTS.high),
  mid: reachFor(CLOUD_BAND_SLOTS.mid),
  low: reachFor(CLOUD_BAND_SLOTS.low),
};

/**
 * The most alpha a band may ever paint (R9). Set by the contrast guard, not by
 * eye: the veil and the puff layer sit behind the masthead and the display
 * headline, so they run thin; the low bank sits below both and can go solid.
 */
export const CLOUD_ALPHA_CAPS: Readonly<Record<CloudBandId, number>> = {
  high: 0.3,
  mid: 0.32,
  low: 0.5,
};

/**
 * How each band takes its colour: a mix between two cool sky stops. Higher
 * `mix` leans on the paler stop, which is what makes a cirrus veil read as
 * light gauze and a low deck read as a dark mass against a bright horizon.
 */
const TINT_RECIPES: Readonly<
  Record<CloudBandId, { from: number; to: number; mix: number }>
> = {
  high: { from: 1, to: 3, mix: 0.62 },
  mid: { from: 2, to: 3, mix: 0.42 },
  low: { from: 1, to: 3, mix: 0.3 },
};

export interface CloudBand {
  id: CloudBandId;
  /** Fraction of the band's slot the puffs fill, 0..1. */
  coverage: number;
  /** Alpha the band paints at, 0..CLOUD_ALPHA_CAPS[id]. */
  opacity: number;
  /** #rrggbb mixed from the live sky stops — cool, always. */
  tint: string;
  slot: CloudSlot;
}

export type CloudBandSet = Readonly<Record<CloudBandId, CloudBand>>;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const fraction = (percent: number): number => clamp01(percent / 100);

function stopAt(stops: readonly string[], index: number): string {
  const stop = stops[index];
  if (!stop) throw new Error(`sky stop ${String(index)} missing`);
  return stop;
}

/**
 * How much of each band's slot the forecast fills, 0..1 — the one place a
 * percentage becomes a fraction. The scene reads this directly to decide how
 * many puffs a deck draws, which is coverage's only other consumer; `band`
 * below takes the same numbers, so the two can never drift apart.
 */
export function cloudCoverage(
  sample: CloudSample,
): Readonly<Record<CloudBandId, number>> {
  return {
    high: fraction(sample.highPercent),
    mid: fraction(sample.midPercent),
    low: fraction(sample.lowPercent),
  };
}

function band(
  id: CloudBandId,
  cover: number,
  stops: readonly string[],
): CloudBand {
  const recipe = TINT_RECIPES[id];
  return {
    id,
    coverage: cover,
    // Eased so a thin layer still shows, then flattening into the cap.
    opacity: CLOUD_ALPHA_CAPS[id] * cover ** 0.8,
    tint: mixHex(stopAt(stops, recipe.from), stopAt(stops, recipe.to), recipe.mix),
    slot: CLOUD_BAND_SLOTS[id],
  };
}

/**
 * Per-band render parameters for one instant. `stops` are the five sky stops
 * the scene is painting right now, zenith first (KTD4).
 */
export function cloudBands(sample: CloudSample, stops: readonly string[]): CloudBandSet {
  const cover = cloudCoverage(sample);
  return {
    high: band("high", cover.high, stops),
    mid: band("mid", cover.mid, stops),
    low: band("low", cover.low, stops),
  };
}

/**
 * How much of a full layer swallows the sun. Low deck is total — you do not
 * see a sunrise through overcast; cirrus only mutes it.
 */
const SUN_EXTINCTION: Readonly<Record<CloudBandId, number>> = {
  low: 1,
  mid: 0.82,
  high: 0.45,
};

/** Stars go first: a veil that only mutes the sun already washes them out. */
const STAR_EXTINCTION: Readonly<Record<CloudBandId, number>> = {
  low: 1,
  mid: 0.9,
  high: 0.6,
};

function transmittance(
  sample: CloudSample,
  extinction: Readonly<Record<CloudBandId, number>>,
): number {
  return (
    (1 - extinction.low * fraction(sample.lowPercent)) *
    (1 - extinction.mid * fraction(sample.midPercent)) *
    (1 - extinction.high * fraction(sample.highPercent))
  );
}

/**
 * What the sun still gets through, 0..1: the multiplier for the disc, both
 * blooms, the rim light and the haze (R2). 1 under a clear sky, 0 under solid
 * low overcast, and — the point of KTD9 — well clear of 0 on a 50/50 morning.
 */
export function sunTransmittance(sample: CloudSample): number {
  return clamp01(transmittance(sample, SUN_EXTINCTION));
}

/** The same, for star opacity (R2): 1 leaves the field alone, 0 puts it out. */
export function starTransmittance(sample: CloudSample): number {
  return clamp01(transmittance(sample, STAR_EXTINCTION));
}

/**
 * How much of a full layer hides the RIDGE. The crest is 45 km out: low
 * stratus sits in the sightline and erases it, a mid deck grays it down, and
 * cirrus overhead barely touches it. Distinct from SUN_EXTINCTION on
 * purpose — a thin mid veil that still lets a glow through has already cost
 * you the far ridge.
 */
const RIDGE_EXTINCTION: Readonly<Record<CloudBandId, number>> = {
  low: 1,
  mid: 0.55,
  high: 0.1,
};

/**
 * How gone the ridge is, 0..1: the murk veil's opacity. 0 under a clear sky;
 * ~0.97 under solid overcast, where the range reads as not existing at all —
 * which is what a covered morning here actually looks like.
 */
export function ridgeObscuration(sample: CloudSample): number {
  return clamp01(1 - transmittance(sample, RIDGE_EXTINCTION));
}

/**
 * Past scattered cover a deck stops being separate masses and closes into a
 * continuous sheet: the band paints its tint edge to edge, scaled by this
 * fraction, under the same per-band alpha cap the puffs answer to. 0 through
 * 55% cover (puffs alone carry it), easing to 1 at 95% — a full sheet at the
 * cap is exactly the worst case the contrast guard already composites.
 */
export function sheetOpacity(cover: number): number {
  const t = clamp01((cover - 0.55) / 0.4);
  return t * t * (3 - 2 * t);
}

/** One soft-edged mass. Coordinates are normalised; the scene sets the scale. */
export interface CloudPuff {
  /** Centre across the viewport, 0..1. */
  x: number;
  /** Centre down the band's own slot, 0..1. */
  y: number;
  /** Radius as a fraction of viewport width. */
  r: number;
  /** Horizontal elongation, >= 1 — how streaky the mass is. */
  stretch: number;
  /** The puff's share of the band alpha, 0..1, for the gradient's inner stop. */
  weight: number;
  /** Relative drift rate, so a band never moves in lockstep. */
  drift: number;
}

export type CloudPuffField = Readonly<Record<CloudBandId, readonly CloudPuff[]>>;

/** Fixed so the sky looks the same on every load and every resize. */
export const CLOUD_PUFF_SEED = 20260814;

/** Count, size and streak per band — this is the "character" half of R1. */
const PUFF_SHAPES: Readonly<
  Record<
    CloudBandId,
    { count: number; r: [number, number]; stretch: [number, number]; weight: [number, number] }
  >
> = {
  high: { count: 22, r: [0.03, 0.075], stretch: [3.2, 5.4], weight: [0.35, 0.7] },
  mid: { count: 15, r: [0.06, 0.15], stretch: [1.5, 2.4], weight: [0.5, 0.95] },
  low: { count: 10, r: [0.09, 0.22], stretch: [2, 3.2], weight: [0.6, 1] },
};

/**
 * The deterministic puff field, in emission order. A band draws its first
 * `visiblePuffCount(coverage, …)` puffs, so coverage grows the mass without
 * ever reshuffling the sky.
 */
export function cloudPuffs(seed: number = CLOUD_PUFF_SEED): CloudPuffField {
  const rnd = lcg(seed);
  const between = ([lo, hi]: [number, number]): number => lo + rnd() * (hi - lo);
  const puffsFor = (id: CloudBandId): CloudPuff[] => {
    const shape = PUFF_SHAPES[id];
    return Array.from({ length: shape.count }, () => ({
      x: rnd(),
      y: rnd(),
      r: between(shape.r),
      stretch: between(shape.stretch),
      weight: between(shape.weight),
      drift: 0.6 + rnd() * 0.8,
    }));
  };
  // Drawn in source order, so the field is the same field every time.
  return { high: puffsFor("high"), mid: puffsFor("mid"), low: puffsFor("low") };
}

/** How many of a band's puffs to draw at `coverage`; the rest stay hidden. */
export function visiblePuffCount(coverage: number, total: number): number {
  return Math.round(clamp01(coverage) * total);
}
