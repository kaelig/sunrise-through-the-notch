/**
 * The sky test override (`?sky=...`): a URL parameter that paints a chosen
 * cloud state so the rendering can be inspected on demand, instead of waiting
 * for the real forecast to produce the morning you want to look at.
 *
 * `?sky=overcast` (any preset below) or `?sky=<low>,<mid>,<high>` with layer
 * cover percentages, e.g. `?sky=85,10,0` for a marine layer. The override
 * feeds the scene the same MorningOutlook shape the verdict would, derived
 * with the live obscuration and tier math, so what you preview is exactly
 * what a forecast with those layers would paint.
 *
 * Honesty (R1, R3): the caller must render a visible marker whenever the
 * override is active — a painted sky must never pass as a forecast. Anything
 * unparseable comes back null, meaning no override.
 */

import {
  obscurationPercent,
  tierForClearness,
  type CloudSample,
  type MorningOutlook,
} from "./weather.ts";

/** Named states spanning the deck combinations worth eyeballing. */
export const SKY_PRESETS: Readonly<Record<string, CloudSample>> = {
  clear: { lowPercent: 0, midPercent: 0, highPercent: 5 },
  veil: { lowPercent: 0, midPercent: 5, highPercent: 75 },
  scattered: { lowPercent: 25, midPercent: 15, highPercent: 20 },
  broken: { lowPercent: 45, midPercent: 35, highPercent: 25 },
  marine: { lowPercent: 85, midPercent: 10, highPercent: 0 },
  overcast: { lowPercent: 95, midPercent: 70, highPercent: 40 },
};

const clampPercent = (value: number): number => Math.min(100, Math.max(0, value));

/** `"45,35,25"` → a sample (clamped to 0–100), or null when malformed. */
function sampleFromTriple(raw: string): CloudSample | null {
  const parts = raw.split(",").map((part) => Number(part.trim()));
  if (parts.length !== 3 || parts.some((value) => !Number.isFinite(value))) {
    return null;
  }
  const [low, mid, high] = parts as [number, number, number];
  return {
    lowPercent: clampPercent(low),
    midPercent: clampPercent(mid),
    highPercent: clampPercent(high),
  };
}

/**
 * The outlook to force-feed the scene for `location.search`, or null when the
 * page carries no (usable) `sky` parameter.
 */
export function skyOverrideFromSearch(search: string): MorningOutlook | null {
  const raw = new URLSearchParams(search).get("sky");
  if (raw === null) return null;
  const sample = SKY_PRESETS[raw.toLowerCase()] ?? sampleFromTriple(raw);
  if (!sample) return null;
  const obscuration = obscurationPercent(sample);
  const clearness = Math.max(0, 100 - obscuration);
  return {
    clearnessPercent: clearness,
    obscurationPercent: obscuration,
    tier: tierForClearness(clearness),
    coverage: "full",
    worstPointId: "viewpoint",
    layers: sample,
  };
}
