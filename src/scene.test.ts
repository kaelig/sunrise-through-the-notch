// @vitest-environment happy-dom
/**
 * U3 scene-weather tests (plan scenarios 1–5) and U4 sky-motion tests
 * (scenarios 1–4, 6).
 *
 * The scene has to paint the forecast without ever inventing it: no live
 * outlook means no weather visuals at all and a painted sky bit-for-bit
 * unchanged (R3); an outlook that carries no layers is the same as no outlook
 * (KTD7). When there IS cover, it has to reach the light — disc, blooms, rim,
 * haze and the star field all answer to the U2 transmittance functions (R2,
 * KTD9) — and it must arrive without motion sickness: static under reduced
 * motion (R8), and held back until the entrance has finished so nothing fades
 * in over the authored moment (R10).
 *
 * U4 adds the night the entrance opens from: a per-date rail floor deep
 * enough to saturate the stars and shallow enough to stay inside the painted
 * palette (R7, KTD8), a twinkle that never flattens the field's seeded depth,
 * and shooting stars that are scheduled — never a persistent rAF — and stop
 * dead under reduced motion or a hidden tab (R6, R8, R10).
 *
 * U7 turns that field with the light (R12): the sky pivots on the north
 * celestial pole at the sidereal rate, which is positional state and not
 * ambient motion, so it follows the rail even under reduced motion. The turn
 * has to hold two guarantees at once — never bare a corner of the sky, and
 * never move a value of the 260 stars U4 seeded.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vite-plus/test";

import realAlmanacJson from "../data/almanac.json";
import horizonJson from "../data/horizon.json";
import type { Almanac } from "./lib/almanac.ts";
import type { ObserverLocation } from "./lib/astronomy.ts";
import type { HorizonProfile } from "./lib/horizon.ts";
import type { CloudSample, MorningOutlook } from "./lib/weather.ts";
import {
  LIGHT_T_MAX,
  LIGHT_T_MIN,
  REST_LIGHT_T,
  SIDEREAL_DEG_PER_MIN,
  STAR_FIELD,
  createScene,
  type SceneMediaQuery,
  type SceneView,
} from "./scene.ts";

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

/**
 * The same site with a second morning half a year off. In June the sun sinks
 * far more slowly, so that morning reaches much further back than September's
 * — which is what makes it a floor a date change can pull out from under a
 * sweep already in flight.
 */
const twoMorningAlmanac: Almanac = {
  ...almanac,
  startDate: "2026-06-21",
  endDate: "2026-09-23",
  days: [
    {
      date: "2026-06-21",
      crossingUtc: "2026-06-21T12:15:00.000Z",
      crossingAzimuthDeg: 90,
      score: 40,
      windowId: null,
    },
    ...almanac.days,
  ],
};

/** The shipped almanac, for the seasonal floor sweep at the end of the file. */
const realAlmanac = realAlmanacJson as unknown as Almanac;

const observer: ObserverLocation = {
  latitude: 47.70765,
  longitude: -122.22206,
  elevationMeters: 100,
};

function makeScene(reducedMotion = false): SceneView {
  return sceneWith({ matches: reducedMotion });
}

function sceneWith(
  query: SceneMediaQuery,
  viewport = { width: 1280, height: 800 },
): SceneView {
  return createScene({
    profile,
    almanac,
    observer,
    matchMedia: () => query,
    viewport: () => viewport,
  });
}

/**
 * A `MediaQueryList` stub that can be flipped mid-session, the way an OS-level
 * reduced-motion switch flips under a page that is already open (R8).
 */
function liveQuery(initial = false): {
  query: SceneMediaQuery;
  set(matches: boolean): void;
} {
  const listeners: ((event: { matches: boolean }) => void)[] = [];
  const query: SceneMediaQuery = {
    matches: initial,
    addEventListener(_type, listener) {
      listeners.push(listener);
    },
  };
  return {
    query,
    set(matches: boolean): void {
      query.matches = matches;
      for (const listener of listeners) listener({ matches });
    },
  };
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
  const layer = scene.layers.find((each) => each.classList.contains("clouds"));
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

  it("takes the drift off the bands there is no forecast to move", () => {
    const scene = makeScene();
    const clouds = cloudsRoot(scene);
    // Empty decks: nothing is drawn, so nothing may keep an infinite
    // transform animation (and its compositor layer) alive behind it.
    expect(clouds.classList.contains("clouds--live")).toBe(false);
    expect(css).toMatch(
      /\.clouds:not\(\.clouds--live\)\s+\.cloud-drift\s*\{[^}]*animation:\s*none/,
    );

    scene.setWeather(outlookOf(OVERCAST));
    expect(clouds.classList.contains("clouds--live")).toBe(true);

    scene.setWeather(null);
    expect(clouds.classList.contains("clouds--live")).toBe(false);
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

  it("swallows the ridge in murk under heavy cover (R1)", () => {
    const scene = makeScene();
    scene.draw();
    const murk = scene.svg.querySelector(".ridge-murk")!;
    // Clear sky: the veil is off and the range stands as drawn.
    expect(Number(murk.getAttribute("opacity"))).toBe(0);

    scene.setWeather(outlookOf(OVERCAST));
    scene.draw();
    // Solid low deck: the far range effectively does not exist. The veil
    // covers the terrain shape and wears the sky's own horizon stop.
    expect(Number(murk.getAttribute("opacity"))).toBeGreaterThan(0.95);
    expect(murk.getAttribute("d")).toBe(
      scene.svg.querySelector(".terrain")?.getAttribute("d"),
    );

    scene.setWeather(null);
    scene.draw();
    expect(Number(murk.getAttribute("opacity"))).toBe(0);
  });

  it("closes heavy decks into sheets and leaves scattered ones as puffs", () => {
    const scene = makeScene();
    scene.setWeather(outlookOf(OVERCAST));
    const sheetOf = (id: string): number =>
      Number(
        cloudsRoot(scene)
          .querySelector<HTMLElement>(`.cloud-band--${id}`)!
          .style.getPropertyValue("--cb-sheet"),
      );
    expect(sheetOf("low")).toBe(1);
    expect(sheetOf("mid")).toBe(0);

    scene.setWeather(outlookOf(BROKEN));
    // 40% low cover is scattered: puffs carry it, no sheet.
    expect(sheetOf("low")).toBe(0);

    scene.setWeather(null);
    expect(sheetOf("low")).toBe(0);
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

/* ------------------------------------------------------------------ */
/* U4 scenario 1: the rail reaches real darkness (R7, KTD8)            */
/* ------------------------------------------------------------------ */

describe("reachable darkness (R7, KTD8)", () => {
  it("derives a floor that saturates the stars inside the painted palette", () => {
    const scene = makeScene();
    const bounds = scene.getLightBounds();
    expect(bounds.max).toBe(LIGHT_T_MAX);
    // Deeper than the old fixed bound, and derived rather than authored.
    expect(bounds.min).toBeLessThan(LIGHT_T_MIN);

    scene.setLightT(bounds.min);
    scene.draw();
    // R7, both halves: dark enough for the stars to be fully out, never below
    // the palette's lowest keyframe, where every frame would render alike.
    expect(scene.getSunAltitude()).toBeLessThanOrEqual(-11);
    expect(scene.getSunAltitude()).toBeGreaterThanOrEqual(-12);
    expect(num("--star-op")).toBeGreaterThanOrEqual(0.95);
  });

  it("clamps the light to the derived floor", () => {
    const scene = makeScene();
    const { min } = scene.getLightBounds();
    scene.setLightT(min - 40);
    expect(scene.getLightT()).toBe(min);
  });

  it("still agrees with the published crossing at t = 0 (KTD5)", () => {
    const scene = makeScene();
    scene.setLightT(0);
    scene.draw();
    // The fixture's crossing azimuth is 90; the anchor is the ridge line
    // there minus the sun's semidiameter, whatever the real sun was doing.
    const { spanDeg, centerAz } = scene.getView();
    const expectedX = (90 - (centerAz - spanDeg / 2)) * (1280 / spanDeg);
    const cx = Number(scene.svg.querySelector("circle.sun-disc")!.getAttribute("cx"));
    expect(Math.abs(cx - expectedX)).toBeLessThan(1);
    expect(scene.getSunAltitude()).toBeCloseTo(0.5 - 0.267, 6);
  });
});

/* ------------------------------------------------------------------ */
/* U4 scenario 6: the entrance dwells in the dark before it rises      */
/* ------------------------------------------------------------------ */

describe("the entrance opens from the dark (R7)", () => {
  it("holds at the floor long enough for the stars to register", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback): number => {
      frames.push(cb);
      return frames.length;
    });
    try {
      const scene = makeScene();
      const floor = scene.getLightBounds().min;
      const start = performance.now();
      scene.boot(() => undefined);

      for (const at of [16, 500, 850]) {
        frames.shift()?.(start + at);
        expect(scene.getLightT()).toBe(floor);
        expect(num("--star-op")).toBeGreaterThanOrEqual(0.8);
      }

      frames.shift()?.(start + 2000);
      expect(scene.getLightT()).toBeGreaterThan(floor);

      for (let guard = 0; frames.length > 0 && guard < 40; guard += 1) {
        frames.shift()?.(start + 60_000);
      }
      expect(scene.getLightT()).toBe(REST_LIGHT_T);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renders at rest with no dwell under reduced motion (R8)", () => {
    const scene = makeScene(true);
    scene.boot(() => undefined);
    expect(scene.getLightT()).toBe(REST_LIGHT_T);
  });

  it("keeps the sweep inside a floor the date changed under it (R7)", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback): number => {
      frames.push(cb);
      return frames.length;
    });
    /** Runs every frame queued so far; anything re-queued waits its turn. */
    const runFrames = (at: number): void => {
      for (const frame of frames.splice(0, frames.length)) frame(at);
    };
    try {
      const scene = createScene({
        profile,
        almanac: twoMorningAlmanac,
        observer,
        matchMedia: () => ({ matches: false }),
        viewport: () => ({ width: 1280, height: 800 }),
      });
      const deep = scene.getLightBounds().min;
      const start = performance.now();
      scene.boot(() => undefined);
      runFrames(start + 16);
      expect(scene.getLightT()).toBe(deep);

      // The visitor picks a shallower morning while the light is still coming
      // up. The sweep was launched from June's floor; it may not carry the
      // light back below September's.
      scene.setDate("2026-09-23");
      const shallow = scene.getLightBounds().min;
      expect(shallow).toBeGreaterThan(deep);

      runFrames(start + 1000);
      expect(scene.getLightT()).toBeGreaterThanOrEqual(shallow);
      expect(scene.getLightT()).toBeGreaterThanOrEqual(scene.getLightBounds().min);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/* ------------------------------------------------------------------ */
/* U4 scenario 4: twinkle keeps the field's seeded depth (R6)          */
/* ------------------------------------------------------------------ */

describe("twinkle (R6, R8)", () => {
  const twinklers = (scene: SceneView): SVGGElement[] => [
    ...scene.svg.querySelectorAll<SVGGElement>("g.star-tw"),
  ];

  it("animates a seeded subset without flattening the field's depth", () => {
    const scene = makeScene();
    expect(scene.svg.querySelectorAll("circle.star").length).toBe(STAR_FIELD.total);

    // A quarter of what the FRAME holds, not a quarter of the seeded stream:
    // the margin outnumbers the visible field, so the budget is an absolute
    // count of animated groups (~65) rather than a share of 1356.
    const groups = twinklers(scene);
    expect(groups.length).toBeGreaterThan(40);
    expect(groups.length).toBeLessThan(100);

    // The seeded opacity stays on the circle; the group carries the motion,
    // so a twinkling star is still as near or as far as the seed made it.
    const seeded = groups.map((group) =>
      group.querySelector("circle.star")!.getAttribute("opacity"),
    );
    expect(seeded.every((o) => Number(o) > 0)).toBe(true);
    expect(new Set(seeded).size).toBeGreaterThan(10);

    scene.setLightT(-30);
    scene.draw();
    expect(
      groups.map((g) => g.querySelector("circle.star")!.getAttribute("opacity")),
    ).toEqual(seeded);

    // Per-star timing, also from the seed: no two stars breathe together.
    const timings = groups.map(
      (g) =>
        `${g.style.getPropertyValue("--tw-dur")}/${g.style.getPropertyValue("--tw-delay")}`,
    );
    expect(new Set(timings).size).toBeGreaterThan(10);
  });

  it("marks the field out once the dawn has faded it to nothing", () => {
    const stars = (scene: SceneView): DOMTokenList =>
      scene.svg.querySelector(".stars")!.classList;
    const scene = makeScene();
    scene.draw();
    // At rest the light stands two minutes past the crossing: nothing left to
    // breathe, so the twinkle is switched off rather than animated invisibly.
    expect(num("--star-op")).toBe(0);
    expect(stars(scene).contains("stars--out")).toBe(true);

    scene.setLightT(scene.getLightBounds().min);
    scene.draw();
    expect(num("--star-op")).toBeGreaterThan(0);
    expect(stars(scene).contains("stars--out")).toBe(false);
  });

  it("marks the field static under reduced motion", () => {
    expect(makeScene(true).svg.querySelector(".stars")!.classList.contains("stars--static")).toBe(true);
    expect(makeScene(false).svg.querySelector(".stars")!.classList.contains("stars--static")).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* U4 scenarios 2–3: shooting stars are scheduled, never persistent    */
/* ------------------------------------------------------------------ */

/* The DOM environment's import.meta.url is not a file URL; the stylesheet is
   read from the project root, which is where the test runner starts. */
const css = readFileSync(`${process.cwd()}/src/styles.css`, "utf8");

function setHidden(hidden: boolean): void {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => (hidden ? "hidden" : "visible"),
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

const streaks = (scene: SceneView): number =>
  scene.svg.querySelectorAll(".shooting-star").length;

/**
 * Puts the scene where the stars actually are. A streak is only ever fired
 * into a field with light left in it, and the field's opacity is written by
 * `draw` — so a test that never draws is testing the un-drawn default rather
 * than the spawn gate.
 */
function lit(scene: SceneView): SceneView {
  scene.setLightT(scene.getLightBounds().min);
  scene.draw();
  return scene;
}

describe("shooting stars (R6, R8, R10)", () => {
  it("draws the streak in the star field's own ink", () => {
    expect([...css.matchAll(/--star-ink:/g)].length).toBe(1);
    expect(css).toMatch(/\.star\s*\{[^}]*fill:\s*var\(--star-ink\)/);
    expect(css).toMatch(/\.shooting-star\s*\{[^}]*stroke:\s*var\(--star-ink\)/);
  });

  it("never schedules one under reduced motion (R8)", () => {
    vi.useFakeTimers();
    try {
      const scene = makeScene(true);
      vi.advanceTimersByTime(300_000);
      expect(streaks(scene)).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("spawns one, cleans it up, and never leaves a persistent frame loop", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    try {
      const scene = lit(makeScene());
      expect(streaks(scene)).toBe(0);
      vi.advanceTimersByTime(14_000);
      expect(streaks(scene)).toBe(1);
      // The sweep timer, not the animation's promise, is what clears the node
      // — so a throttled or never-resolving animation cannot strand it.
      vi.advanceTimersByTime(4000);
      expect(streaks(scene)).toBe(0);
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it("fires none into a field the dawn has already faded out", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    try {
      const scene = makeScene();
      // At rest the light stands past the crossing: the field's opacity is
      // zero, so a streak would be one invisible node after another.
      scene.draw();
      expect(num("--star-op")).toBe(0);
      vi.advanceTimersByTime(300_000);
      expect(streaks(scene)).toBe(0);
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it("suspends while the tab is hidden and resumes when it comes back (R10)", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    try {
      const scene = lit(makeScene());
      vi.advanceTimersByTime(14_000);
      expect(streaks(scene)).toBe(1);

      setHidden(true);
      expect(streaks(scene)).toBe(0);
      vi.advanceTimersByTime(300_000);
      expect(streaks(scene)).toBe(0);

      setHidden(false);
      vi.advanceTimersByTime(14_000);
      expect(streaks(scene)).toBe(1);
    } finally {
      setHidden(false);
      Reflect.deleteProperty(document, "visibilityState");
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

});

/* ------------------------------------------------------------------ */
/* U5 scenario 2: reduced motion is live, not a construction snapshot  */
/* ------------------------------------------------------------------ */

/* R8: an OS-level reduced-motion switch has to take effect in the page that
   is already open. The scene owns the media query, so its own behaviour —
   stillness, the streak scheduler, the frame ease, the entrance — reads the
   live state rather than a constant captured at construction, and anything
   downstream subscribes. */

describe("live reduced motion (R8)", () => {
  it("stops ambient motion the moment it turns on, with no reload", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    try {
      const motion = liveQuery(false);
      const scene = sceneWith(motion.query);
      vi.advanceTimersByTime(14_000);
      expect(streaks(scene)).toBe(1);
      expect(scene.reducedMotion).toBe(false);

      motion.set(true);
      expect(scene.reducedMotion).toBe(true);
      expect(cloudsRoot(scene).classList.contains("clouds--static")).toBe(true);
      expect(scene.svg.querySelector(".stars")!.classList.contains("stars--static")).toBe(true);
      // The streak in flight goes, and no replacement is ever scheduled.
      expect(streaks(scene)).toBe(0);
      vi.advanceTimersByTime(300_000);
      expect(streaks(scene)).toBe(0);
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it("hands the sky back its motion when the preference turns off", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    try {
      const motion = liveQuery(false);
      const scene = lit(sceneWith(motion.query));

      motion.set(true);
      expect(cloudsRoot(scene).classList.contains("clouds--static")).toBe(true);
      vi.advanceTimersByTime(300_000);
      expect(streaks(scene)).toBe(0);

      motion.set(false);
      expect(scene.reducedMotion).toBe(false);
      expect(cloudsRoot(scene).classList.contains("clouds--static")).toBe(false);
      // The scheduler restarts on the spot: no reload, and no waiting for the
      // next date change to put a streak back in the sky.
      vi.advanceTimersByTime(14_000);
      expect(streaks(scene)).toBe(1);
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it("reports every change to its subscribers", () => {
    const motion = liveQuery(false);
    const scene = sceneWith(motion.query);
    const seen: boolean[] = [];
    scene.onReducedMotionChange((reduced) => seen.push(reduced));
    // The first call is the current state, so a subscriber needs no second
    // reading of its own to render correctly.
    expect(seen).toEqual([false]);

    motion.set(true);
    motion.set(true); // no change, no notification
    motion.set(false);
    expect(seen).toEqual([false, true, false]);
  });

  it("lands the entrance at rest when reduced motion arrives mid-sweep", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback): number => {
      frames.push(cb);
      return frames.length;
    });
    try {
      const motion = liveQuery(false);
      const scene = sceneWith(motion.query);
      const floor = scene.getLightBounds().min;
      const start = performance.now();
      scene.boot(() => undefined);

      frames.shift()?.(start + 2000);
      expect(scene.getLightT()).toBeGreaterThan(floor);
      expect(scene.getLightT()).toBeLessThan(REST_LIGHT_T);

      motion.set(true);
      frames.shift()?.(start + 2100);
      expect(scene.getLightT()).toBe(REST_LIGHT_T);
      // The sweep is over: nothing is left asking for another frame.
      expect(frames.length).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/* ------------------------------------------------------------------ */
/* U7: the sky turns with the light (R12), and the twinkle quietens    */
/* ------------------------------------------------------------------ */

interface Turn {
  angle: number;
  x: number;
  y: number;
}

/** The rotation the star group is carrying this frame. */
function starTurn(scene: SceneView): Turn {
  const attr = scene.svg.querySelector(".stars")?.getAttribute("transform") ?? "";
  const parsed = /^rotate\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\)$/.exec(attr);
  if (!parsed) throw new Error(`the star field carries no rotation: "${attr}"`);
  return { angle: Number(parsed[1]), x: Number(parsed[2]), y: Number(parsed[3]) };
}

/** Where a point lands once the turn is applied to it. */
function turned(turn: Turn, x: number, y: number): { x: number; y: number } {
  const radians = (turn.angle * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = x - turn.x;
  const dy = y - turn.y;
  return { x: turn.x + dx * cos - dy * sin, y: turn.y + dx * sin + dy * cos };
}

/** The star band: the top 94% of the sky, above the measured ridge line. */
const skyHeightOf = (width: number, height: number): number =>
  Math.round(height * (width >= 900 ? 0.53 : 0.58)) * 0.94;

describe("sidereal rotation (R12)", () => {
  it("turns the field at the sidereal rate, anchored on the crossing", () => {
    const scene = makeScene();
    for (const t of [REST_LIGHT_T, 0, -20, -60]) {
      scene.setLightT(t);
      scene.draw();
      expect(starTurn(scene).angle).toBeCloseTo(
        -SIDEREAL_DEG_PER_MIN * scene.getLightT(),
        2,
      );
    }
  });

  it("pivots off the upper left and lifts the field up and to the right", () => {
    const scene = makeScene();
    const floor = scene.getLightBounds().min;

    scene.setLightT(floor);
    scene.draw();
    const night = starTurn(scene);
    // Due north at the observer's latitude: off the top left of an
    // east-facing frame, on both axes.
    expect(night.x).toBeLessThan(0);
    expect(night.y).toBeLessThan(0);
    const before = turned(night, 640, 400);

    scene.setLightT(0);
    scene.draw();
    const dawn = starTurn(scene);
    const after = turned(dawn, 640, 400);

    // Counter-clockwise on screen as the light climbs: stars near the eastern
    // horizon rise, they do not set.
    expect(dawn.angle).toBeLessThan(night.angle);
    expect(after.x).toBeGreaterThan(before.x);
    expect(after.y).toBeLessThan(before.y);
  });

  it("does not drift while the light stands still", () => {
    const scene = makeScene();
    scene.setLightT(-40);
    scene.draw();
    const first = scene.svg.querySelector(".stars")?.getAttribute("transform");
    for (let again = 0; again < 5; again += 1) scene.draw();
    expect(scene.svg.querySelector(".stars")?.getAttribute("transform")).toBe(first);
  });

  it("follows the rail under reduced motion (R8, R12)", () => {
    const scene = makeScene(true);
    scene.setLightT(-50);
    scene.draw();
    const night = starTurn(scene).angle;

    scene.setLightT(0);
    scene.draw();
    // Positional state, not ambient motion: the sky still turns with the
    // light, and only the breath is switched off.
    expect(starTurn(scene).angle).toBeLessThan(night);
    expect(scene.svg.querySelector(".stars")?.classList.contains("stars--static")).toBe(
      true,
    );
  });

  it("never bares a corner of the sky while the stars are out", () => {
    for (const [width, height] of [
      [1280, 800],
      [390, 844],
      [1920, 1080],
    ] as const) {
      const scene = sceneWith({ matches: false }, { width, height });
      const skyH = skyHeightOf(width, height);
      const { min, max } = scene.getLightBounds();
      for (let t = min; t <= max; t += 1) {
        scene.setLightT(t);
        scene.draw();
        // Past −3.5° the field's opacity is zero: there is no sky left to
        // bare, and the rail's bright end is allowed to run off the field.
        if (scene.getSunAltitude() > -3.5) continue;
        const back = starTurn(scene);
        back.angle = -back.angle;
        for (const [cx, cy] of [
          [0, 0],
          [width, 0],
          [0, skyH],
          [width, skyH],
        ] as const) {
          // Wind the turn back: where in the seeded field this corner of the
          // frame is drawing its stars from.
          const source = turned(back, cx, cy);
          expect(source.x / width).toBeGreaterThanOrEqual(STAR_FIELD.xMin);
          expect(source.x / width).toBeLessThanOrEqual(STAR_FIELD.xMax);
          expect(source.y / skyH).toBeGreaterThanOrEqual(STAR_FIELD.yMin);
          expect(source.y / skyH).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("leaves the 260 stars U4 seeded exactly where they were", () => {
    let seed = 20260923;
    const rnd = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const seeded = Array.from({ length: STAR_FIELD.visible }, () => {
      const star = {
        x: rnd(),
        y: rnd() ** 1.5,
        r: 0.35 + rnd() ** 2.4 * 1.15,
        o: 0.2 + rnd() * 0.8,
      };
      rnd(); // twinkle
      rnd(); // period
      rnd(); // delay
      return star;
    });

    const scene = makeScene();
    scene.draw();
    const circles = [...scene.svg.querySelectorAll<SVGCircleElement>("circle.star")];
    expect(circles.length).toBe(STAR_FIELD.total);
    expect(STAR_FIELD.total).toBeGreaterThan(STAR_FIELD.visible);

    const skyH = skyHeightOf(1280, 800);
    seeded.forEach((star, index) => {
      const node = circles[index];
      expect(node?.getAttribute("r")).toBe(star.r.toFixed(2));
      expect(node?.getAttribute("opacity")).toBe(star.o.toFixed(2));
      expect(node?.getAttribute("cx")).toBe((star.x * 1280).toFixed(1));
      expect(node?.getAttribute("cy")).toBe((star.y * skyH).toFixed(1));
    });
  });

  it("keeps the margin stars at the visible field's own density", () => {
    const scene = makeScene();
    scene.draw();
    const circles = [...scene.svg.querySelectorAll<SVGCircleElement>("circle.star")];
    const margins = circles.slice(STAR_FIELD.visible);
    const area =
      (STAR_FIELD.xMax - STAR_FIELD.xMin) * (1 - STAR_FIELD.yMin) - 1;
    expect(margins.length / area).toBeCloseTo(STAR_FIELD.visible, -1);

    // And none of them in the visible box, or the sky would crowd at rest.
    const inside = margins.filter((node) => {
      const x = Number(node.getAttribute("cx")) / 1280;
      const y = Number(node.getAttribute("cy")) / skyHeightOf(1280, 800);
      return x >= 0 && x <= 1 && y >= 0;
    });
    expect(inside).toEqual([]);
  });
});

describe("quiet twinkle (R6)", () => {
  /** The named keyframes block, braces and all. */
  function keyframes(name: string): string {
    const at = css.indexOf(`@keyframes ${name}`);
    if (at < 0) throw new Error(`no @keyframes ${name} in the stylesheet`);
    let depth = 0;
    for (let i = css.indexOf("{", at); i < css.length; i += 1) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}" && (depth -= 1) === 0) return css.slice(at, i + 1);
    }
    throw new Error(`unterminated @keyframes ${name}`);
  }

  it("breathes barely at all — no keyframe below 0.8", () => {
    const dips = [...keyframes("star-twinkle").matchAll(/opacity:\s*([\d.]+)/g)].map(
      (match) => Number(match[1]),
    );
    expect(dips.length).toBeGreaterThan(1);
    expect(Math.min(...dips)).toBeGreaterThanOrEqual(0.8);
    expect(Math.max(...dips)).toBe(1);
  });

  it("breathes slowly: every star on a 4-8 second cycle", () => {
    const scene = makeScene();
    const cycles = [...scene.svg.querySelectorAll<SVGGElement>("g.star-tw")].map(
      (group) => Number.parseFloat(group.style.getPropertyValue("--tw-dur")),
    );
    expect(cycles.length).toBeGreaterThan(0);
    expect(Math.min(...cycles)).toBeGreaterThanOrEqual(4);
    expect(Math.max(...cycles)).toBeLessThanOrEqual(8);
  });
});

/* ------------------------------------------------------------------ */
/* R7, KTD8: the floor holds on every kind of morning, not one fixture */
/* ------------------------------------------------------------------ */

/* The fixture morning above is a single equinox date on a toy ridge. The
   floor search is a walk over real altitudes, and the sun's descent rate
   changes by a factor of two across the year — so the promise the rail's
   lower end makes ("as dark as this morning gets, and still inside the
   painted palette") has to be checked against the shipped almanac and the
   shipped horizon, right across the seasons. */

describe("the rail's floor across the year (R7, KTD8)", () => {
  it("lands in the painted band with the stars fully out, on every season", () => {
    const scene = createScene({
      profile: horizonJson as unknown as HorizonProfile,
      almanac: realAlmanac,
      observer,
      matchMedia: () => ({ matches: true }),
      viewport: () => ({ width: 1280, height: 800 }),
    });

    const dates = [
      // Both solstices and both equinoxes: the extremes of the sun's rate.
      "2026-03-20",
      "2026-06-21",
      "2026-09-22",
      "2026-12-21",
      // And every morning the site actually recommends.
      ...realAlmanac.windows.map((window) => window.peakDate),
    ];

    for (const date of dates) {
      scene.setDate(date);
      scene.setLightT(scene.getLightBounds().min);
      scene.draw();
      // Dark enough to saturate the field, shallow enough that the palette
      // still has a colour for it — a minute further back paints the same
      // frame as every minute after it.
      expect(scene.getSunAltitude(), date).toBeGreaterThanOrEqual(-12);
      expect(scene.getSunAltitude(), date).toBeLessThanOrEqual(-11);
      expect(num("--star-op"), date).toBeGreaterThanOrEqual(0.95);
    }
  });
});
