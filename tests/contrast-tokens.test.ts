/**
 * First Light palette guard (R8, R12): the page's copy sits on a sky and a
 * terrain that JavaScript repaints every frame from src/lib/sky-palette.ts,
 * so contrast is asserted at the palette level, against EVERY state the scene
 * can paint — axe only ever sees one frame (and cannot judge the SVG scene at
 * all, axe-core issue #1819).
 *
 * Zones, from the composition in index.html / src/styles.css:
 * - masthead copy (h1, .place) renders in the top of the sky: stops s0–s1;
 * - the display headline (.scene-headline) and its dateline (.scene-date)
 *   span the upper sky: stops s0–s2, both at display size (>= 24px), so
 *   WCAG 1.4.3 large-text 3:1 applies;
 * - land copy (--ink, --ink-land, --amber) sits on the terrain fill, which
 *   ranges from TERRAIN_NIGHT to TERRAIN_DAY;
 * - stars are visible only while the sun is below -3.5°, against s0–s2.
 *
 * Clouds (R9) paint over those same stops, so the copy is checked a second
 * time against the stop-plus-cloud composite at each band's alpha cap. The
 * caps in src/lib/cloud-sky.ts answer to this file: a cap that fails here gets
 * lowered there, never waived.
 *
 * The fixed ink tokens are parsed straight from the stylesheet so a palette
 * edit there cannot drift away from this guard.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

import {
  CLOUD_ALPHA_CAPS,
  CLOUD_BAND_IDS,
  CLOUD_BAND_REACH,
  CLOUD_BAND_SLOTS,
  cloudBands,
} from "../src/lib/cloud-sky.ts";
import {
  BLOOM_KEYFRAMES,
  SKY_KEYFRAMES,
  TERRAIN_DAY,
  TERRAIN_NIGHT,
  terrainColorAt,
} from "../src/lib/sky-palette.ts";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

const TOKEN_PATTERN = /--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g;

function parseTokens(source: string): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const match of source.matchAll(TOKEN_PATTERN)) {
    const name = match[1];
    const value = match[2];
    if (name !== undefined && value !== undefined) tokens.set(name, value);
  }
  return tokens;
}

/** WCAG 2.x relative luminance of a #rrggbb color. */
function relativeLuminance(hex: string): number {
  const channel = (offset: number): number => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG contrast ratio between two #rrggbb colors, >= 1. */
function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

const tokens = parseTokens(css);

function token(name: string): string {
  const value = tokens.get(name);
  if (!value) throw new Error(`token --${name} missing from src/styles.css`);
  return value;
}

/** Every value stop `index` can take across the sky keyframes. */
function skyStopStates(indices: readonly number[]): string[] {
  return SKY_KEYFRAMES.flatMap((frame) =>
    indices.map((i) => {
      const stop = frame.stops[i];
      if (!stop) throw new Error(`sky keyframe missing stop ${String(i)}`);
      return stop;
    }),
  );
}

/** The terrain fill's range, sampled across the lighting sweep. */
function terrainStates(): string[] {
  const altitudes = [-12, -8, -6, -4, -2, -0.9, 0, 1, 2.5, 6];
  return [TERRAIN_NIGHT, TERRAIN_DAY, ...altitudes.map(terrainColorAt)];
}

/** `over` painted on `under` at `alpha`, the way the browser composites it. */
function composite(over: string, alpha: number, under: string): string {
  const blend = (offset: number): string => {
    const o = parseInt(over.slice(offset, offset + 2), 16);
    const u = parseInt(under.slice(offset, offset + 2), 16);
    return Math.round(u + (o - u) * alpha)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${blend(1)}${blend(3)}${blend(5)}`;
}

interface CloudState {
  label: string;
  stopIndex: number;
  composite: string;
}

/**
 * The worst cloud state over each sky stop: every band at its alpha cap, over
 * every stop its slot can sit against, at every keyframe. Bands are checked
 * one at a time because their slots are disjoint (asserted below), so no pixel
 * ever carries two of them.
 */
function cloudStates(): CloudState[] {
  return SKY_KEYFRAMES.flatMap((frame) => {
    const bands = cloudBands(
      { lowPercent: 100, midPercent: 100, highPercent: 100 },
      frame.stops,
    );
    return CLOUD_BAND_IDS.flatMap((id) =>
      CLOUD_BAND_REACH[id].map((stopIndex) => {
        const stop = frame.stops[stopIndex];
        if (!stop) throw new Error(`sky keyframe missing stop ${String(stopIndex)}`);
        return {
          label: `${id} band at ${String(CLOUD_ALPHA_CAPS[id])} over s${String(
            stopIndex,
          )} (altitude ${String(frame.altitude)})`,
          stopIndex,
          composite: composite(bands[id].tint, CLOUD_ALPHA_CAPS[id], stop),
        };
      }),
    );
  });
}

const cloudOverStops = cloudStates();

/** Cloud states that can sit behind copy in zone `indices`. */
function cloudStatesOver(indices: readonly number[]): (readonly [string, string])[] {
  return cloudOverStops
    .filter((state) => indices.includes(state.stopIndex))
    .map((state) => [state.label, state.composite] as const);
}

describe("First Light palette contrast", () => {
  it("defines the fixed ink tokens", () => {
    for (const name of ["ink", "ink-sky", "ink-land", "amber"]) {
      expect(tokens.has(name), `--${name} defined as a #rrggbb hex`).toBe(true);
    }
  });

  it("keeps the sky and bloom tables the same length", () => {
    expect(SKY_KEYFRAMES.length).toBe(BLOOM_KEYFRAMES.length);
  });

  describe("sky copy", () => {
    it.for(skyStopStates([0, 1]))(
      "masthead ink (--ink-sky) on top-sky stop %s >= 4.5:1",
      (stop) => {
        expect(contrastRatio(token("ink-sky"), stop)).toBeGreaterThanOrEqual(4.5);
      },
    );

    it.for(skyStopStates([0, 1]))(
      "masthead title (--ink) on top-sky stop %s >= 4.5:1",
      (stop) => {
        expect(contrastRatio(token("ink"), stop)).toBeGreaterThanOrEqual(4.5);
      },
    );

    // The display headline is large text (clamp floor 2rem = 32px, weight
    // 300 >= 24px threshold): WCAG 1.4.3 large-text minimum 3:1. The
    // dateline under it (.scene-date, 1.5rem = 24px, same --ink) rides on
    // this same guard — shrink it below 24px and this stops covering it.
    it.for(skyStopStates([0, 1, 2]))(
      "display headline (--ink) on upper-sky stop %s >= 3:1",
      (stop) => {
        expect(contrastRatio(token("ink"), stop)).toBeGreaterThanOrEqual(3);
      },
    );
  });

  describe("sky copy over cloud (R9, KTD4)", () => {
    it("keeps the cloud band slots disjoint", () => {
      // This is what licenses checking one band at a time: two bands cannot
      // stack on one pixel, so a single band at its cap IS the worst case.
      const slots = CLOUD_BAND_IDS.map((id) => CLOUD_BAND_SLOTS[id]);
      for (let i = 1; i < slots.length; i += 1) {
        expect(slots[i]?.top).toBeGreaterThanOrEqual(slots[i - 1]?.bottom ?? 0);
      }
    });

    it.for(cloudStatesOver([0, 1]))(
      "masthead ink (--ink-sky) on %s >= 4.5:1",
      ([, fill]) => {
        expect(contrastRatio(token("ink-sky"), fill)).toBeGreaterThanOrEqual(4.5);
      },
    );

    it.for(cloudStatesOver([0, 1]))(
      "masthead title (--ink) on %s >= 4.5:1",
      ([, fill]) => {
        expect(contrastRatio(token("ink"), fill)).toBeGreaterThanOrEqual(4.5);
      },
    );

    it.for(cloudStatesOver([0, 1, 2]))(
      "display headline (--ink) on %s >= 3:1",
      ([, fill]) => {
        expect(contrastRatio(token("ink"), fill)).toBeGreaterThanOrEqual(3);
      },
    );
  });

  describe("land copy", () => {
    it.for(terrainStates())("body ink (--ink) on terrain %s >= 4.5:1", (fill) => {
      expect(contrastRatio(token("ink"), fill)).toBeGreaterThanOrEqual(4.5);
    });

    it.for(terrainStates())(
      "secondary ink (--ink-land) on terrain %s >= 4.5:1",
      (fill) => {
        expect(contrastRatio(token("ink-land"), fill)).toBeGreaterThanOrEqual(4.5);
      },
    );

    it.for(terrainStates())("amber (--amber) on terrain %s >= 4.5:1", (fill) => {
      expect(contrastRatio(token("amber"), fill)).toBeGreaterThanOrEqual(4.5);
    });

    // Control affordances (rail thumb, focus ring) are non-text: 1.4.11, 3:1.
    it.for(terrainStates())(
      "amber controls (--amber) on terrain %s >= 3:1",
      (fill) => {
        expect(contrastRatio(token("amber"), fill)).toBeGreaterThanOrEqual(3);
      },
    );
  });

  describe("scene graphics (1.4.11, 3:1)", () => {
    // Stars are fully visible only below -3.5° of sun altitude; the sky can
    // reach the -2 keyframe before --star-op fades them out entirely.
    const nightSkies = SKY_KEYFRAMES.filter((f) => f.altitude <= -2).flatMap(
      (f) => [f.stops[0], f.stops[1], f.stops[2]],
    );
    it.for(nightSkies)("star fill on night sky %s >= 3:1", (stop) => {
      expect(contrastRatio("#dfe6ff", stop ?? "#000000")).toBeGreaterThanOrEqual(3);
    });

    // From civil twilight up, the terrain cutout must keep a legible edge
    // against the horizon stop behind it (the rim light and haze add more).
    // Deep night (< -5.5°) is deliberately near-black-on-black: the dashed
    // track, the notch mark, and the stars carry the scene there.
    it.for(
      SKY_KEYFRAMES.filter((f) => f.altitude >= -5.5).map(
        (f) => [f.altitude, f.stops[4]] as const,
      ),
    )(
      "terrain against its horizon stop at altitude %s >= 1.3:1",
      ([altitude, horizon]) => {
        expect(
          contrastRatio(terrainColorAt(altitude), horizon ?? "#000000"),
        ).toBeGreaterThanOrEqual(1.3);
      },
    );
  });
});
