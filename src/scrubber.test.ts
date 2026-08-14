// @vitest-environment happy-dom
/**
 * U5 DOM tests (plan test scenarios 2–6, DOM side) via happy-dom: the date
 * scrubber, the rendered silhouette it drives, and the reduced-motion guard.
 * The silhouette assertions live here too — this file covers the whole
 * composed U5 interaction surface.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { Almanac } from "./lib/almanac.ts";
import type { ObserverLocation } from "./lib/astronomy.ts";
import type { HorizonProfile } from "./lib/horizon.ts";
import {
  azimuthToX,
  elevationToY,
  type SilhouetteMapping,
} from "./lib/silhouette-path.ts";
import { createScrubber, type Scrubber } from "./scrubber.ts";
import { createSilhouette } from "./silhouette.ts";

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const fixtureProfile: HorizonProfile = {
  azimuthStart: 80,
  azimuthStep: 10,
  elevations: [2, 1, 2],
};

const fixtureMapping: SilhouetteMapping = {
  width: 100,
  height: 50,
  azimuthMinDeg: 80,
  azimuthMaxDeg: 100,
  elevationMinDeg: 0,
  elevationMaxDeg: 5,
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

function makeSilhouette(matchMedia?: (query: string) => { matches: boolean }) {
  return createSilhouette({
    profile: fixtureProfile,
    almanac: fixtureAlmanac,
    observer,
    mapping: fixtureMapping,
    matchMedia,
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
/* Silhouette (scenarios 2, 3, 5, 6)                                   */
/* ------------------------------------------------------------------ */

describe("silhouette", () => {
  it("renders terrain, notch highlight, sun track, and crossing marker", () => {
    const view = makeSilhouette();
    view.setDate("2026-03-17");
    const svg = view.element.querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe("0 0 100 50");
    expect(svg.querySelector("path.terrain")?.getAttribute("d")).toMatch(/^M .* Z$/);
    expect(svg.querySelector("path.notch-highlight")?.getAttribute("d")).toMatch(/^M /);
    expect(svg.querySelector("g.crossing-marker")).toBeTruthy();
  });

  it("styles the below-ridge portion of the track distinctly (scenario 2)", () => {
    const view = makeSilhouette();
    view.setDate("2026-03-17");
    const below = view.element.querySelector("path.sun-track--below-ridge")!;
    const above = view.element.querySelector("path.sun-track")!;
    expect(below.getAttribute("d")).toMatch(/^M /);
    expect(above.getAttribute("d")).toMatch(/^M /);
    expect(above.classList.contains("sun-track--below-ridge")).toBe(false);
  });

  it("places the marker at the ALMANAC's azimuth and time, not client astronomy (scenario 3)", () => {
    const view = makeSilhouette();
    view.setDate("2026-03-17");
    const marker = view.element.querySelector("g.crossing-marker")!;
    // Fixture azimuth 91.0 -> x 55; ridge at 91.0 interpolates to 1.1 deg -> y 39.
    const x = azimuthToX(fixtureMapping, 91);
    const y = elevationToY(fixtureMapping, 1.1);
    expect(x).toBe(55);
    expect(y).toBe(39);
    expect(marker.getAttribute("transform")).toBe(`translate(${x} ${y})`);
    // 2026-03-17T14:07Z is 7:07 AM PDT.
    expect(view.element.querySelector("figcaption")?.textContent).toContain("7:07");
  });

  it("hides the marker when the almanac has no crossing for the day", () => {
    const view = makeSilhouette();
    view.setDate("2026-03-18");
    const marker = view.element.querySelector("g.crossing-marker")!;
    expect(marker.getAttribute("hidden")).not.toBeNull();
  });

  it("updates the track when the date changes (scenario 5)", () => {
    const view = makeSilhouette();
    view.setDate("2026-03-15");
    const d1 = view.element.querySelector("path.sun-track")!.getAttribute("d");
    view.setDate("2026-03-20");
    const d2 = view.element.querySelector("path.sun-track")!.getAttribute("d");
    expect(d1).toBeTruthy();
    expect(d2).toBeTruthy();
    expect(d2).not.toBe(d1);
  });

  it("disables the track transition under prefers-reduced-motion (scenario 6)", () => {
    const queries: string[] = [];
    const matchMedia = vi.fn((query: string) => {
      queries.push(query);
      return { matches: true };
    });
    const view = makeSilhouette(matchMedia);
    expect(queries).toContain("(prefers-reduced-motion: reduce)");
    expect(view.element.classList.contains("silhouette--reduced-motion")).toBe(true);
  });

  it("keeps transitions when motion is not reduced", () => {
    const view = makeSilhouette(() => ({ matches: false }));
    expect(view.element.classList.contains("silhouette--reduced-motion")).toBe(false);
  });
});
