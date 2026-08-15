/**
 * The First Light sky: keyframed palettes indexed by the sun's altitude above
 * the true horizon, hand-mixed against Cascade dawns — indigo, slate, the
 * green-cyan twilight arch, plum, amber.
 *
 * Kept as data + pure helpers so the scene renders from it AND the contrast
 * guard (tests/contrast-tokens.test.ts) can assert copy stays readable over
 * every sky state the page can paint. The base gradient stays cool all the
 * way down: warmth belongs to the sun's blooms, never to a band painted
 * across the whole horizon.
 */

/** Five gradient stops, zenith first, per altitude keyframe. */
export type SkyStops = readonly [string, string, string, string, string];

export interface SkyKeyframe {
  /** Sun altitude above the true horizon, degrees. */
  altitude: number;
  stops: SkyStops;
}

export interface BloomKeyframe {
  altitude: number;
  /** Broad twilight wash along the horizon. */
  wide: string;
  /** Tight bloom around the sun itself. */
  core: string;
  /** Opacity of the innermost sun-core bloom, 0..1. */
  coreOpacity: number;
}

export const SKY_KEYFRAMES: readonly SkyKeyframe[] = [
  { altitude: -12, stops: ["#04060e", "#070c1a", "#0c1428", "#111a2e", "#171e30"] },
  { altitude: -8, stops: ["#050810", "#0a1122", "#111d38", "#1a2942", "#20263c"] },
  { altitude: -5.5, stops: ["#070b18", "#0d1730", "#17284b", "#27395a", "#32354b"] },
  { altitude: -3.5, stops: ["#090e1e", "#101d3a", "#1c3159", "#31486a", "#443f52"] },
  { altitude: -2, stops: ["#0b1224", "#142443", "#233c67", "#405270", "#564956"] },
  { altitude: -0.9, stops: ["#0e1729", "#182b4c", "#2b4471", "#4d5f7c", "#674f56"] },
  { altitude: -0.1, stops: ["#101b2f", "#1c3256", "#334c79", "#5c6c86", "#775757"] },
  { altitude: 0.9, stops: ["#132033", "#22395e", "#3c5683", "#6f7c92", "#8a675e"] },
  { altitude: 2.5, stops: ["#17263c", "#284167", "#48628d", "#8593a5", "#a2806c"] },
  { altitude: 6, stops: ["#1d2f48", "#2f4c74", "#56709b", "#a3b0bd", "#bfa088"] },
];

export const BLOOM_KEYFRAMES: readonly BloomKeyframe[] = [
  { altitude: -12, wide: "#161a30", core: "#1d1c33", coreOpacity: 0 },
  { altitude: -8, wide: "#22254a", core: "#2b2646", coreOpacity: 0 },
  { altitude: -5.5, wide: "#382e57", core: "#4a3350", coreOpacity: 0 },
  { altitude: -3.5, wide: "#583a54", core: "#7a4048", coreOpacity: 0.04 },
  { altitude: -2, wide: "#7a4438", core: "#b25a3a", coreOpacity: 0.13 },
  { altitude: -0.9, wide: "#96513c", core: "#d97a38", coreOpacity: 0.3 },
  { altitude: -0.1, wide: "#a55c3e", core: "#f0913f", coreOpacity: 0.46 },
  { altitude: 0.9, wide: "#b26a42", core: "#ffab52", coreOpacity: 0.62 },
  { altitude: 2.5, wide: "#bc7a4c", core: "#ffc274", coreOpacity: 0.72 },
  { altitude: 6, wide: "#c99a6c", core: "#ffdca4", coreOpacity: 0.8 },
];

/** Terrain fill at full night and full daylight; the scene mixes between. */
export const TERRAIN_NIGHT = "#04070a";
export const TERRAIN_DAY = "#0a1113";

const toLinear = (v: number): number => (v / 255) ** 2.2;
const toSrgbChannel = (v: number): number =>
  Math.round(Math.max(0, v) ** (1 / 2.2) * 255);

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Blends two #rrggbb colours in linear light so midtones stay luminous. */
export function mixHex(a: string, b: string, t: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  const out = ca.map((channel, i) => {
    const la = toLinear(channel);
    const lb = toLinear(cb[i] ?? 0);
    return toSrgbChannel(la + (lb - la) * t)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${out.join("")}`;
}

export interface KeyframeSpan<T> {
  lo: T;
  hi: T;
  /** Interpolation position between lo and hi, 0..1. */
  t: number;
}

/** Finds the keyframe pair bracketing `altitude` (clamped at the ends). */
export function keyframeSpan<T extends { altitude: number }>(
  table: readonly T[],
  altitude: number,
): KeyframeSpan<T> {
  let i = 0;
  while (i < table.length - 2 && altitude > (table[i + 1]?.altitude ?? 0)) i += 1;
  const lo = table[i];
  const hi = table[i + 1];
  if (!lo || !hi) throw new Error("keyframe table needs at least two rows");
  const t = Math.min(1, Math.max(0, (altitude - lo.altitude) / (hi.altitude - lo.altitude)));
  return { lo, hi, t };
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The five interpolated sky stops for a sun altitude. */
export function skyStopsAt(altitude: number): string[] {
  const { lo, hi, t } = keyframeSpan(SKY_KEYFRAMES, altitude);
  return lo.stops.map((stop, i) => mixHex(stop, hi.stops[i] ?? stop, t));
}

export interface BloomState {
  wide: string;
  core: string;
  coreOpacity: number;
}

export function bloomAt(altitude: number): BloomState {
  const { lo, hi, t } = keyframeSpan(BLOOM_KEYFRAMES, altitude);
  return {
    wide: mixHex(lo.wide, hi.wide, t),
    core: mixHex(lo.core, hi.core, t),
    coreOpacity: lo.coreOpacity + (hi.coreOpacity - lo.coreOpacity) * t,
  };
}

/** Terrain fill for a sun altitude (mirrors the scene's lighting mix). */
export function terrainColorAt(altitude: number): string {
  return mixHex(TERRAIN_NIGHT, TERRAIN_DAY, smoothstep(-6, 1.5, altitude));
}
