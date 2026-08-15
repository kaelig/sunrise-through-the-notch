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
 * dead under reduced motion, a hidden tab, or an ambient pause (R6, R8, R10).
 */

import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vite-plus/test";

import type { Almanac } from "./lib/almanac.ts";
import type { ObserverLocation } from "./lib/astronomy.ts";
import type { HorizonProfile } from "./lib/horizon.ts";
import type { CloudSample, MorningOutlook } from "./lib/weather.ts";
import {
  LIGHT_T_MAX,
  LIGHT_T_MIN,
  REST_LIGHT_T,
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

const observer: ObserverLocation = {
  latitude: 47.70765,
  longitude: -122.22206,
  elevationMeters: 100,
};

function makeScene(reducedMotion = false): SceneView {
  return sceneWith({ matches: reducedMotion });
}

function sceneWith(query: SceneMediaQuery): SceneView {
  return createScene({
    profile,
    almanac,
    observer,
    matchMedia: () => query,
    viewport: () => ({ width: 1280, height: 800 }),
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
    expect(scene.svg.querySelectorAll("circle.star").length).toBe(260);

    const groups = twinklers(scene);
    expect(groups.length).toBeGreaterThan(30);
    expect(groups.length).toBeLessThan(120);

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
      const scene = makeScene();
      expect(streaks(scene)).toBe(0);
      vi.advanceTimersByTime(14_000);
      expect(streaks(scene)).toBe(1);
      // Paused animations never fire animationend; the node still goes.
      vi.advanceTimersByTime(4000);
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
      const scene = makeScene();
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

  it("stops for an ambient pause and starts again when it lifts (U5 hook)", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    try {
      const scene = makeScene();
      vi.advanceTimersByTime(14_000);
      expect(streaks(scene)).toBe(1);

      scene.setAmbientPaused(true);
      expect(streaks(scene)).toBe(0);
      expect(cloudsRoot(scene).classList.contains("clouds--static")).toBe(true);
      expect(scene.svg.querySelector(".stars")!.classList.contains("stars--static")).toBe(true);
      vi.advanceTimersByTime(300_000);
      expect(streaks(scene)).toBe(0);

      scene.setAmbientPaused(false);
      expect(cloudsRoot(scene).classList.contains("clouds--static")).toBe(false);
      vi.advanceTimersByTime(14_000);
      expect(streaks(scene)).toBe(1);
    } finally {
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
   downstream (the pause control) subscribes. */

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

  it("hands motion back to the pause toggle's own state when it turns off", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    try {
      const motion = liveQuery(false);
      const scene = sceneWith(motion.query);

      // The visitor paused the sky, THEN reduced motion arrived and left.
      scene.setAmbientPaused(true);
      motion.set(true);
      motion.set(false);
      expect(scene.reducedMotion).toBe(false);
      expect(cloudsRoot(scene).classList.contains("clouds--static")).toBe(true);
      vi.advanceTimersByTime(300_000);
      expect(streaks(scene)).toBe(0);

      // Lifting the pause is what starts it again.
      scene.setAmbientPaused(false);
      expect(cloudsRoot(scene).classList.contains("clouds--static")).toBe(false);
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
