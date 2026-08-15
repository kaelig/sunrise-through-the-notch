// @vitest-environment happy-dom
/**
 * U5 DOM tests (plan test scenarios 2–6, DOM side) via happy-dom: the date
 * scrubber, the rendered First Light scene it drives, and the reduced-motion
 * guard. The scene assertions live here too — this file covers the whole
 * composed U5 interaction surface.
 *
 * The ambient pause control (R8, WCAG 2.2.2) is tested here as the composition
 * it actually is: the scrubber's toggle wired to a real scene, so a click has
 * to reach the cloud drift and the star twinkle, and a live reduced-motion
 * switch has to take the control off the page.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { Almanac } from "./lib/almanac.ts";
import type { ObserverLocation } from "./lib/astronomy.ts";
import type { HorizonProfile } from "./lib/horizon.ts";
import { createScene, type SceneMediaQuery, type SceneView } from "./scene.ts";
import { createScrubber, type Scrubber } from "./scrubber.ts";

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const fixtureProfile: HorizonProfile = {
  azimuthStart: 80,
  azimuthStep: 10,
  elevations: [2, 1, 2],
};

const observer: ObserverLocation = {
  latitude: 47.70765,
  longitude: -122.22206,
  elevationMeters: 92,
};

/** Hand-built almanac: the marker must follow THESE values, not client astronomy. */
const fixtureAlmanac: Almanac = {
  generatedAt: "2026-01-01T00:00:00.000Z",
  startYear: 2026,
  endYear: 2026,
  startDate: "2026-03-15",
  endDate: "2026-03-20",
  timeZone: "America/Los_Angeles",
  notch: {
    candidateId: "notch-fixture",
    azimuthLeft: 85,
    azimuthRight: 95,
    azimuthCenter: 90,
    widthDeg: 10,
    validated: false,
  },
  windowThreshold: 50,
  windows: [],
  days: [
    day("2026-03-15", "2026-03-15T14:09:00.000Z", 89.4, 88),
    day("2026-03-16", "2026-03-16T14:08:00.000Z", 90.2, 96),
    day("2026-03-17", "2026-03-17T14:07:00.000Z", 91, 80),
    day("2026-03-18", null, null, 0),
    day("2026-03-19", "2026-03-19T14:04:00.000Z", 92.6, 48),
    day("2026-03-20", "2026-03-20T14:03:00.000Z", 93.4, 32),
  ],
};

function day(
  date: string,
  crossingUtc: string | null,
  crossingAzimuthDeg: number | null,
  score: number,
): Almanac["days"][number] {
  return { date, crossingUtc, crossingAzimuthDeg, score, windowId: null };
}

function makeScene(matchMedia?: (query: string) => SceneMediaQuery): SceneView {
  return createScene({
    profile: fixtureProfile,
    almanac: fixtureAlmanac,
    observer,
    matchMedia: matchMedia ?? (() => ({ matches: false })),
    viewport: () => ({ width: 1000, height: 600 }),
  });
}

function keydown(target: EventTarget, key: string): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
}

/* ------------------------------------------------------------------ */
/* Scrubber (scenarios 4 and 5)                                        */
/* ------------------------------------------------------------------ */

describe("scrubber", () => {
  let changes: string[];
  let scrubber: Scrubber;
  let slider: HTMLInputElement;
  let status: HTMLElement;

  beforeEach(() => {
    changes = [];
    scrubber = createScrubber({
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      initialDate: "2026-01-05",
      onDateChange: (date) => changes.push(date),
    });
    document.body.replaceChildren(scrubber.element);
    slider = scrubber.element.querySelector('input[type="range"]')!;
    status = scrubber.element.querySelector('[role="status"]')!;
  });

  it("renders a labeled slider snapped to whole days with a human-readable value", () => {
    expect(slider.min).toBe("0");
    expect(slider.max).toBe("9");
    expect(slider.step).toBe("1");
    expect(slider.value).toBe("4");
    expect(slider.getAttribute("aria-valuetext")).toBe("January 5, 2026");
    const label = scrubber.element.querySelector(`label[for="${slider.id}"]`);
    expect(label?.textContent).toBeTruthy();
  });

  it("moves exactly one day per arrow key", () => {
    keydown(slider, "ArrowRight");
    expect(scrubber.getDate()).toBe("2026-01-06");
    keydown(slider, "ArrowLeft");
    keydown(slider, "ArrowLeft");
    expect(scrubber.getDate()).toBe("2026-01-04");
    expect(changes).toEqual(["2026-01-06", "2026-01-05", "2026-01-04"]);
    expect(slider.getAttribute("aria-valuetext")).toBe("January 4, 2026");
  });

  it("reaches the almanac bounds with Home and End", () => {
    keydown(slider, "Home");
    expect(scrubber.getDate()).toBe("2026-01-01");
    keydown(slider, "End");
    expect(scrubber.getDate()).toBe("2026-01-10");
  });

  it("steps one day per prev/next button click", () => {
    const prev = scrubber.element.querySelector<HTMLButtonElement>(".scrub-prev")!;
    const next = scrubber.element.querySelector<HTMLButtonElement>(".scrub-next")!;
    next.click();
    expect(scrubber.getDate()).toBe("2026-01-06");
    prev.click();
    prev.click();
    expect(scrubber.getDate()).toBe("2026-01-04");
  });

  it("announces via the live region when clamped at the first date", () => {
    scrubber.setDate("2026-01-01");
    keydown(slider, "ArrowLeft");
    expect(scrubber.getDate()).toBe("2026-01-01");
    expect(status.textContent).toContain("first");
    expect(status.textContent).toContain("January 1, 2026");
  });

  it("announces via the live region when clamped at the last date", () => {
    scrubber.setDate("2026-01-10");
    scrubber.element.querySelector<HTMLButtonElement>(".scrub-next")!.click();
    expect(scrubber.getDate()).toBe("2026-01-10");
    expect(status.textContent).toContain("last");
    expect(status.textContent).toContain("January 10, 2026");
  });

  it("accepts an in-range date from the native date picker", () => {
    const picker = scrubber.element.querySelector<HTMLInputElement>('input[type="date"]')!;
    expect(picker.min).toBe("2026-01-01");
    expect(picker.max).toBe("2026-01-10");
    picker.value = "2026-01-08";
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    expect(scrubber.getDate()).toBe("2026-01-08");
    expect(changes).toContain("2026-01-08");
    expect(status.textContent).toBe("");
  });

  it("clamps an out-of-range picked date and announces it", () => {
    const picker = scrubber.element.querySelector<HTMLInputElement>('input[type="date"]')!;
    picker.value = "2025-12-25";
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    expect(scrubber.getDate()).toBe("2026-01-01");
    expect(status.textContent).toContain("outside");
    expect(status.textContent).toContain("January 1, 2026");
  });
});

/* ------------------------------------------------------------------ */
/* Scene (scenarios 2, 3, 5, 6)                                        */
/* ------------------------------------------------------------------ */

describe("scene", () => {
  it("renders terrain, sun disc, track, and the notch's bearing mark", () => {
    const view = makeScene();
    view.setDate("2026-03-17");
    view.draw();
    expect(view.svg.getAttribute("viewBox")).toBe("0 0 1000 600");
    expect(view.svg.querySelector("path.terrain")?.getAttribute("d")).toMatch(
      /^M.*Z$/,
    );
    expect(view.svg.querySelector("circle.sun-disc")?.getAttribute("cx")).toBeTruthy();
    expect(view.svg.querySelector("line.notch-mark")?.getAttribute("x1")).toBeTruthy();
  });

  it("styles the below-ridge portion of the track distinctly (scenario 2)", () => {
    const view = makeScene();
    view.setDate("2026-03-17");
    view.draw();
    const below = view.svg.querySelector("path.sun-track--below-ridge")!;
    const above = view.svg.querySelector("path.sun-track")!;
    expect(below.getAttribute("d")).toMatch(/^M/);
    expect(above.getAttribute("d")).toMatch(/^M/);
    expect(above.classList.contains("sun-track--below-ridge")).toBe(false);
    // The below-ridge copy is clipped to the terrain: "behind the mountain".
    expect(below.getAttribute("clip-path")).toBeTruthy();
  });

  it("anchors the sun at the ALMANAC's azimuth and time, not client astronomy (scenario 3)", () => {
    const view = makeScene();
    view.setDate("2026-03-17");
    view.setLightT(0); // first light: the published crossing moment
    view.draw();
    // Fixture crossing azimuth is 91.0; reconstruct the linear mapping from
    // the reported view and assert the disc sits exactly there.
    const { spanDeg, centerAz } = view.getView();
    const pxPerAz = 1000 / spanDeg;
    const expectedX = (91 - (centerAz - spanDeg / 2)) * pxPerAz;
    const cx = Number(view.svg.querySelector("circle.sun-disc")!.getAttribute("cx"));
    expect(Math.abs(cx - expectedX)).toBeLessThan(1);
    // 2026-03-17T14:07Z is 7:07 AM PDT — the published time, verbatim.
    expect(view.svg.getAttribute("aria-label")).toContain("7:07");
  });

  it("hides the sun and its track when the almanac has no crossing for the day", () => {
    const view = makeScene();
    view.setDate("2026-03-18");
    view.draw();
    expect(view.svg.querySelector("circle.sun-disc")!.getAttribute("hidden")).not.toBeNull();
    expect(view.svg.querySelector("path.sun-track")!.getAttribute("hidden")).not.toBeNull();
    expect(view.hasCrossing()).toBe(false);
    expect(view.svg.getAttribute("aria-label")).toContain("no ridge crossing");
  });

  it("moves the sun when the date changes (scenario 5)", () => {
    const view = makeScene();
    view.setDate("2026-03-15");
    view.draw();
    const cx1 = view.svg.querySelector("circle.sun-disc")!.getAttribute("cx");
    view.setDate("2026-03-20");
    view.draw();
    const cx2 = view.svg.querySelector("circle.sun-disc")!.getAttribute("cx");
    expect(cx1).toBeTruthy();
    expect(cx2).toBeTruthy();
    expect(cx2).not.toBe(cx1);
  });

  it("writes the sky's custom properties as the light moves", () => {
    const view = makeScene();
    view.setDate("2026-03-17");
    view.setLightT(-40);
    view.draw();
    const nightSky = document.documentElement.style.getPropertyValue("--s0");
    const nightStars = document.documentElement.style.getPropertyValue("--star-op");
    view.setLightT(10);
    view.draw();
    const daySky = document.documentElement.style.getPropertyValue("--s0");
    const dayStars = document.documentElement.style.getPropertyValue("--star-op");
    expect(nightSky).toBeTruthy();
    expect(daySky).not.toBe(nightSky);
    expect(Number(dayStars)).toBeLessThan(Number(nightStars));
  });

  it("reports reduced motion from the media query (scenario 6)", () => {
    const queries: string[] = [];
    const matchMedia = vi.fn((query: string) => {
      queries.push(query);
      return { matches: true };
    });
    const view = makeScene(matchMedia);
    expect(queries).toContain("(prefers-reduced-motion: reduce)");
    expect(view.reducedMotion).toBe(true);
    expect(makeScene(() => ({ matches: false })).reducedMotion).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* The ambient pause control (R8 — WCAG 2.2.2 Pause, Stop, Hide)       */
/* ------------------------------------------------------------------ */

/** The main.ts wiring, assembled here so a click is tested end to end. */
function mountPausable(query: SceneMediaQuery): {
  scene: SceneView;
  pause: HTMLButtonElement;
} {
  const scene = makeScene(() => query);
  const scrubber = createScrubber({
    startDate: "2026-03-15",
    endDate: "2026-03-20",
    initialDate: "2026-03-17",
    onDateChange: () => undefined,
    ambient: { onToggle: (paused) => scene.setAmbientPaused(paused) },
  });
  scene.onReducedMotionChange((reduced) =>
    scrubber.setAmbientControlVisible(!reduced),
  );
  document.body.replaceChildren(scrubber.element);
  const pause = scrubber.element.querySelector<HTMLButtonElement>(".scrub-pause")!;
  return { scene, pause };
}

/* The toggle pauses the sky where it stands; only the reduced-motion
   preference switches the animations off outright. */
const still = (scene: SceneView): boolean => {
  const clouds = scene.layers[1]!.classList.contains("clouds--paused");
  const stars = scene.svg.querySelector(".stars")!.classList.contains("stars--paused");
  expect(clouds).toBe(stars); // the two never disagree
  return clouds;
};

/** Reduced motion's stillness: the animations are removed, not held. */
const switchedOff = (scene: SceneView): boolean => {
  const clouds = scene.layers[1]!.classList.contains("clouds--static");
  const stars = scene.svg.querySelector(".stars")!.classList.contains("stars--static");
  expect(clouds).toBe(stars);
  return clouds;
};

describe("ambient pause control", () => {
  it("is the last control in the jump row, 2.2.2-shaped, and starts unpressed", () => {
    const { pause } = mountPausable({ matches: false });
    const jump = pause.parentElement!;
    expect(jump.className).toBe("scrub-jump");
    expect(jump.lastElementChild).toBe(pause);
    // A native button with a name that does NOT change with state: the state
    // is aria-pressed's job, so the control is never renamed underfoot.
    expect(pause.tagName).toBe("BUTTON");
    expect(pause.type).toBe("button");
    expect(pause.textContent).toBe("Pause the sky");
    expect(pause.getAttribute("aria-pressed")).toBe("false");
    expect(pause.hidden).toBe(false);
  });

  it("stops and restarts the sky, keeping its name and flipping aria-pressed", () => {
    const { scene, pause } = mountPausable({ matches: false });
    expect(still(scene)).toBe(false);

    pause.click();
    expect(pause.getAttribute("aria-pressed")).toBe("true");
    expect(pause.textContent).toBe("Pause the sky");
    expect(still(scene)).toBe(true);

    pause.click();
    expect(pause.getAttribute("aria-pressed")).toBe("false");
    expect(still(scene)).toBe(false);
  });

  it("is absent from the start when reduced motion is already on", () => {
    const { scene, pause } = mountPausable({ matches: true });
    // Nothing to pause: the sky is already still and cannot be un-paused.
    expect(pause.hidden).toBe(true);
    expect(switchedOff(scene)).toBe(true);
    expect(still(scene)).toBe(false);
  });

  it("hides itself when reduced motion turns on and comes back with its state", () => {
    let onChange: ((event: { matches: boolean }) => void) | null = null;
    const query: SceneMediaQuery = {
      matches: false,
      addEventListener: (_type, listener) => {
        onChange = listener;
      },
    };
    const { scene, pause } = mountPausable(query);

    pause.click(); // the visitor paused the sky first
    expect(still(scene)).toBe(true);

    query.matches = true;
    onChange!({ matches: true });
    expect(pause.hidden).toBe(true);
    expect(still(scene)).toBe(true);

    query.matches = false;
    onChange!({ matches: false });
    expect(pause.hidden).toBe(false);
    // The toggle's own state survived: it was pressed, so the sky stays still.
    expect(pause.getAttribute("aria-pressed")).toBe("true");
    expect(still(scene)).toBe(true);

    pause.click();
    expect(still(scene)).toBe(false);
  });

  it("is not rendered at all when no ambient option is given", () => {
    const bare = createScrubber({
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      initialDate: "2026-01-05",
      onDateChange: () => undefined,
    });
    expect(bare.element.querySelector(".scrub-pause")).toBeNull();
    // The setter stays safe to call: there is simply nothing to show or hide.
    expect(() => bare.setAmbientControlVisible(false)).not.toThrow();
  });
});
