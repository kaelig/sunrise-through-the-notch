// @vitest-environment happy-dom
/**
 * U3 scene-weather tests (plan scenarios 1–5).
 *
 * The scene has to paint the forecast without ever inventing it: no live
 * outlook means no weather visuals at all and a painted sky bit-for-bit
 * unchanged (R3); an outlook that carries no layers is the same as no outlook
 * (KTD7). When there IS cover, it has to reach the light — disc, blooms, rim,
 * haze and the star field all answer to the U2 transmittance functions (R2,
 * KTD9) — and it must arrive without motion sickness: static under reduced
 * motion (R8), and held back until the entrance has finished so nothing fades
 * in over the authored moment (R10).
 */

import { describe, expect, it, vi } from "vite-plus/test";

import type { Almanac } from "./lib/almanac.ts";
import type { ObserverLocation } from "./lib/astronomy.ts";
import type { HorizonProfile } from "./lib/horizon.ts";
import type { CloudSample, MorningOutlook } from "./lib/weather.ts";
import { LIGHT_T_MAX, LIGHT_T_MIN, createScene, type SceneView } from "./scene.ts";

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

/** A shallow V centred on azimuth 90, sampled every degree from 80 to 100. */
const profile: HorizonProfile = {
  azimuthStart: 80,
  azimuthStep: 1,
  elevations: [
    1.4, 1.35, 1.3, 1.25, 1.2, 1.1, 1.0, 0.9, 0.8, 0.65, 0.5, 0.65, 0.8, 0.9,
    1.0, 1.1, 1.2, 1.25, 1.3, 1.35, 1.4,
  ],
};

const almanac: Almanac = {
  generatedAt: "2026-01-01T00:00:00.000Z",
  startYear: 2026,
  endYear: 2026,
  startDate: "2026-09-23",
  endDate: "2026-09-23",
  timeZone: "America/Los_Angeles",
  notch: {
    candidateId: "notch-fixture",
    azimuthLeft: 88,
    azimuthRight: 92,
    azimuthCenter: 90,
    widthDeg: 4,
    validated: true,
  },
  windowThreshold: 50,
  windows: [],
  days: [
    {
      date: "2026-09-23",
      crossingUtc: "2026-09-23T14:05:00.000Z",
      crossingAzimuthDeg: 90,
      score: 96,
      windowId: null,
    },
  ],
};

const observer: ObserverLocation = {
  latitude: 47.70765,
  longitude: -122.22206,
  elevationMeters: 100,
};

function makeScene(reducedMotion = false): SceneView {
  return createScene({
    profile,
    almanac,
    observer,
    matchMedia: () => ({ matches: reducedMotion }),
    viewport: () => ({ width: 1280, height: 800 }),
  });
}

function outlookOf(layers?: CloudSample): MorningOutlook {
  return {
    clearnessPercent: 20,
    obscurationPercent: 80,
    tier: "poor",
    coverage: "full",
    worstPointId: "ridge",
    layers,
  };
}

/** Solid low deck: the sun does not get through this (KTD9). */
const OVERCAST: CloudSample = { lowPercent: 100, midPercent: 0, highPercent: 0 };

/** A three-deck morning, none of them solid. */
const BROKEN: CloudSample = { lowPercent: 40, midPercent: 55, highPercent: 70 };

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const prop = (name: string): string =>
  document.documentElement.style.getPropertyValue(name);

const num = (name: string): number => Number(prop(name));

function cloudsRoot(scene: SceneView): HTMLElement {
  const layer = scene.layers[1];
  if (!layer) throw new Error("the scene has no cloud layer");
  return layer;
}

/** How many puffs the scene is currently showing, across all three bands. */
function litPuffs(scene: SceneView): number {
  return [...cloudsRoot(scene).querySelectorAll<HTMLElement>(".cloud-puff")].filter(
    (puff) => puff.style.getPropertyValue("--cp-on") === "1",
  ).length;
}

/** Everything the painted sky is made of — the R3 "unchanged" contract. */
const PAINTED_SKY = [
  "--s0",
  "--s1",
  "--s2",
  "--s3",
  "--s4",
  "--bloom-a",
  "--bloom-b",
  "--bloom-core-op",
  "--bloom-op",
  "--sun-x",
  "--star-op",
  "--land-bg",
  "--ridge-y",
] as const;

function paintedSky(scene: SceneView): Record<string, string> {
  const snapshot: Record<string, string> = {};
  for (const name of PAINTED_SKY) snapshot[name] = prop(name);
  for (const selector of [
    ".sun-disc",
    ".ridge-haze",
    ".ridge-rim--soft",
    ".ridge-rim--sharp",
  ]) {
    snapshot[selector] =
      scene.svg.querySelector(selector)?.getAttribute("opacity") ?? "";
  }
  return snapshot;
}

/* ------------------------------------------------------------------ */
/* Scenario 1: no live outlook → no weather visuals at all (R3, KTD7)  */
/* ------------------------------------------------------------------ */

describe("no forecast (R3, KTD7)", () => {
  it("mounts the cloud layers between the sky and the wide bloom, inert", () => {
    const scene = makeScene();
    expect(scene.layers[0]?.className).toBe("sky");
    const clouds = cloudsRoot(scene);
    expect(clouds.className).toContain("clouds");
    expect(scene.layers[2]?.className).toBe("bloom");
    expect(clouds.getAttribute("aria-hidden")).toBe("true");
    expect(clouds.querySelectorAll(".cloud-band").length).toBe(3);
  });

  it("leaves every band dark and the painted sky untouched", () => {
    const scene = makeScene();
    scene.draw();
    const before = paintedSky(scene);

    for (const outlook of [null, outlookOf()]) {
      scene.setWeather(outlook);
      scene.draw();
      expect(num("--cloud-high-op")).toBe(0);
      expect(num("--cloud-mid-op")).toBe(0);
      expect(num("--cloud-low-op")).toBe(0);
      expect(litPuffs(scene)).toBe(0);
      expect(paintedSky(scene)).toEqual(before);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Scenario 2: overcast dims the light and the stars (R2, KTD9)        */
/* ------------------------------------------------------------------ */

describe("overcast attenuation (R2, KTD9)", () => {
  it("dims the sun disc, the blooms, the rim and the haze", () => {
    const scene = makeScene();
    scene.setLightT(LIGHT_T_MAX);
    scene.draw();
    const clear = paintedSky(scene);
    expect(Number(clear["--bloom-core-op"])).toBeGreaterThan(0);

    scene.setWeather(outlookOf(OVERCAST));
    scene.draw();
    const covered = paintedSky(scene);

    expect(Number(covered["--bloom-core-op"])).toBeLessThan(
      Number(clear["--bloom-core-op"]),
    );
    expect(Number(covered["--bloom-op"])).toBeLessThan(Number(clear["--bloom-op"]));
    expect(Number(covered[".sun-disc"])).toBeLessThan(Number(clear[".sun-disc"]));
    expect(Number(covered[".ridge-haze"])).toBeLessThan(Number(clear[".ridge-haze"]));
    expect(num("--cloud-low-op")).toBeGreaterThan(0);
  });

  it("dims the star field where the stars are actually out", () => {
    const scene = makeScene();
    scene.setLightT(LIGHT_T_MIN);
    scene.draw();
    const clearStars = num("--star-op");
    expect(clearStars).toBeGreaterThan(0);

    scene.setWeather(outlookOf(OVERCAST));
    scene.draw();
    expect(num("--star-op")).toBeLessThan(clearStars);
  });

  it("keeps a half-covered morning well clear of extinction (KTD9)", () => {
    const scene = makeScene();
    scene.setLightT(LIGHT_T_MAX);
    scene.setWeather(outlookOf({ lowPercent: 50, midPercent: 50, highPercent: 50 }));
    scene.draw();
    expect(num("--bloom-op")).toBeGreaterThan(0);
    expect(num("--star-op")).toBeGreaterThanOrEqual(0);
  });
});

/* ------------------------------------------------------------------ */
/* Scenario 3: reduced motion (R8)                                     */
/* ------------------------------------------------------------------ */

describe("reduced motion (R8, KTD5)", () => {
  it("marks the cloud layers static so the drift keyframes are switched off", () => {
    const still = makeScene(true);
    expect(still.reducedMotion).toBe(true);
    expect(cloudsRoot(still).classList.contains("clouds--static")).toBe(true);

    const moving = makeScene(false);
    expect(cloudsRoot(moving).classList.contains("clouds--static")).toBe(false);
    // Drift rates are per-band, so the decks never move in lockstep.
    const rates = [...cloudsRoot(moving).querySelectorAll<HTMLElement>(".cloud-band")]
      .map((band) => band.style.getPropertyValue("--cb-dur"));
    expect(new Set(rates).size).toBe(3);
  });
});

/* ------------------------------------------------------------------ */
/* Scenario 4: weather set mid-entrance lands at rest (R10)            */
/* ------------------------------------------------------------------ */

describe("deferred application (R10)", () => {
  it("holds weather set during the entrance until the light comes to rest", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback): number => {
      frames.push(cb);
      return frames.length;
    });
    try {
      const scene = makeScene();
      const start = performance.now();
      scene.boot(() => undefined);

      // One entrance frame: the light is still climbing.
      frames.shift()?.(start + 20);
      expect(num("--cloud-low-op")).toBe(0);

      scene.setWeather(outlookOf(OVERCAST));
      expect(num("--cloud-low-op")).toBe(0);
      expect(litPuffs(scene)).toBe(0);

      // Run the entrance out.
      for (let guard = 0; frames.length > 0 && guard < 30; guard += 1) {
        frames.shift()?.(start + 60_000);
      }
      expect(scene.getLightT()).toBe(2);
      expect(num("--cloud-low-op")).toBeGreaterThan(0);
      expect(litPuffs(scene)).toBeGreaterThan(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/* ------------------------------------------------------------------ */
/* Scenario 5: tints follow the light, the puff field does not (KTD4)  */
/* ------------------------------------------------------------------ */

describe("tints from the live stops (KTD4)", () => {
  it("re-derives every band tint when the light moves, at fixed density", () => {
    const scene = makeScene();
    scene.setWeather(outlookOf(BROKEN));

    scene.setLightT(-30);
    scene.draw();
    const night = {
      high: prop("--cloud-high-tint"),
      mid: prop("--cloud-mid-tint"),
      low: prop("--cloud-low-tint"),
      puffs: litPuffs(scene),
      op: prop("--cloud-low-op"),
    };
    expect(night.high).toMatch(/^#[0-9a-f]{6}$/);
    expect(night.puffs).toBeGreaterThan(0);

    scene.setLightT(LIGHT_T_MAX);
    scene.draw();
    expect(prop("--cloud-high-tint")).not.toBe(night.high);
    expect(prop("--cloud-mid-tint")).not.toBe(night.mid);
    expect(prop("--cloud-low-tint")).not.toBe(night.low);

    // Coverage is the forecast's, not the light's: same puffs, same alpha.
    expect(litPuffs(scene)).toBe(night.puffs);
    expect(prop("--cloud-low-op")).toBe(night.op);
  });
});
