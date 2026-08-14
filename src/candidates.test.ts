// @vitest-environment happy-dom
/**
 * U11 candidates page tests (plan scenarios 1–2): every enumerated candidate
 * renders with its metadata and a mini-silhouette, the config-selected
 * candidate is visibly marked, and the seed bearing is stated along with the
 * candidate that contains it.
 */

import { describe, expect, it } from "vite-plus/test";

import type { HorizonProfile, NotchCandidate } from "./lib/horizon.ts";
import type { NotchConfig } from "./lib/notch-config.ts";
import {
  candidatesContaining,
  createCandidatesPage,
  miniSilhouetteMapping,
} from "./candidates.ts";

/* ------------------------------------------------------------------ */
/* Fixtures: a synthetic double-notch profile and its two candidates.  */
/* ------------------------------------------------------------------ */

/** 60–120° at 0.5° steps: a 2° ridge with dips at 85–95° and 100–110°. */
function fixtureProfile(): HorizonProfile {
  const elevations: number[] = [];
  for (let index = 0; index <= 120; index += 1) {
    const azimuth = 60 + index * 0.5;
    let elevation = 2;
    if (azimuth >= 85 && azimuth <= 95) elevation = 1.1;
    if (azimuth >= 100 && azimuth <= 110) elevation = 1.4;
    elevations.push(elevation);
  }
  return { azimuthStart: 60, azimuthStep: 0.5, elevations };
}

const candidateA: NotchCandidate = {
  id: "notch-a",
  azimuthLeft: 85,
  azimuthRight: 95,
  azimuthCenter: 90,
  widthDeg: 10,
  depthDeg: 0.9,
  floorElevationDeg: 1.1,
  distanceKm: 42.6,
};

const candidateB: NotchCandidate = {
  id: "notch-b",
  azimuthLeft: 100,
  azimuthRight: 110,
  azimuthCenter: 105,
  widthDeg: 10,
  depthDeg: 0.6,
  floorElevationDeg: 1.4,
  distanceKm: 51.2,
};

const SEED = 90.71;

function page(config: NotchConfig): HTMLElement {
  return createCandidatesPage({
    profile: fixtureProfile(),
    candidates: [candidateA, candidateB],
    config,
    seedBearingDeg: SEED,
  });
}

/* ------------------------------------------------------------------ */
/* Scenario 1: every candidate renders with metadata + mini-silhouette */
/* ------------------------------------------------------------------ */

describe("createCandidatesPage", () => {
  it("renders every candidate with id, azimuth range, width, and depth", () => {
    const element = page({ candidateId: "notch-a", validated: false });
    const items = element.querySelectorAll("[data-candidate-id]");
    expect(items).toHaveLength(2);

    const first = items[0] as HTMLElement;
    expect(first.dataset["candidateId"]).toBe("notch-a");
    expect(first.textContent).toContain("notch-a");
    expect(first.textContent).toContain("85.00°");
    expect(first.textContent).toContain("95.00°");
    expect(first.textContent).toContain("10.00°"); // width
    expect(first.textContent).toContain("0.90°"); // depth
    expect(first.textContent).toContain("1.10°"); // floor elevation
    expect(first.textContent).toContain("42.6 km"); // distance
    expect(first.textContent).toContain("90.00°"); // center

    const second = items[1] as HTMLElement;
    expect(second.dataset["candidateId"]).toBe("notch-b");
    expect(second.textContent).toContain("0.60°");
  });

  it("renders a mini-silhouette SVG spanning each candidate's azimuth range", () => {
    const element = page({ candidateId: "notch-a", validated: false });
    const svgs = element.querySelectorAll("svg");
    expect(svgs).toHaveLength(2);
    for (const svg of svgs) {
      // Terrain path present with real path data.
      const terrain = svg.querySelector("path.terrain");
      expect(terrain).not.toBeNull();
      expect(terrain!.getAttribute("d")).toMatch(/^M /);
      // Notch highlight stroked between the shoulders.
      const highlight = svg.querySelector("path.notch-highlight");
      expect(highlight).not.toBeNull();
      expect(highlight!.getAttribute("d")).toMatch(/^M /);
    }
    // The mapping windows onto the candidate span (padded), not the full sweep.
    const mapping = miniSilhouetteMapping(candidateA, fixtureProfile());
    expect(mapping.azimuthMinDeg).toBeLessThan(candidateA.azimuthLeft);
    expect(mapping.azimuthMaxDeg).toBeGreaterThan(candidateA.azimuthRight);
    expect(mapping.azimuthMinDeg).toBeGreaterThanOrEqual(60);
    expect(mapping.azimuthMaxDeg).toBeLessThanOrEqual(120);
  });

  it("labels each candidate with the id to put in config/notch.json", () => {
    const element = page({ candidateId: "notch-a", validated: false });
    const items = element.querySelectorAll("[data-candidate-id]");
    expect((items[1] as HTMLElement).textContent).toContain(
      '"candidateId": "notch-b"',
    );
  });

  /* ---------------------------------------------------------------- */
  /* Scenario 2: the config-selected candidate is visibly marked       */
  /* ---------------------------------------------------------------- */

  it("marks exactly the configured candidate as selected", () => {
    const element = page({ candidateId: "notch-a", validated: false });
    const selected = element.querySelectorAll(".candidate--selected");
    expect(selected).toHaveLength(1);
    expect((selected[0] as HTMLElement).dataset["candidateId"]).toBe("notch-a");
    expect((selected[0] as HTMLElement).textContent).toContain(
      "Currently selected",
    );
    // The other candidate carries no selected marking.
    const other = element.querySelector('[data-candidate-id="notch-b"]');
    expect(other!.textContent).not.toContain("Currently selected");
  });

  it("moves the selected marking when the config names a different id", () => {
    const element = page({ candidateId: "notch-b", validated: false });
    const selected = element.querySelectorAll(".candidate--selected");
    expect(selected).toHaveLength(1);
    expect((selected[0] as HTMLElement).dataset["candidateId"]).toBe("notch-b");
  });

  /* ---------------------------------------------------------------- */
  /* Seed bearing statement                                            */
  /* ---------------------------------------------------------------- */

  it("states the seed bearing and names the candidate containing it", () => {
    const element = page({ candidateId: "notch-a", validated: false });
    expect(element.textContent).toContain("90.71°");
    const seedNote = element.querySelector(".seed-note");
    expect(seedNote).not.toBeNull();
    expect(seedNote!.textContent).toContain("notch-a");
    expect(seedNote!.textContent).not.toContain("notch-b");
  });
});

describe("candidatesContaining", () => {
  it("returns only candidates whose span contains the bearing", () => {
    expect(candidatesContaining([candidateA, candidateB], SEED)).toEqual([
      candidateA,
    ]);
    expect(candidatesContaining([candidateA, candidateB], 105)).toEqual([
      candidateB,
    ]);
    expect(candidatesContaining([candidateA, candidateB], 98)).toEqual([]);
  });
});
