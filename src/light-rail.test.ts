// @vitest-environment happy-dom
/**
 * U4 light-rail tests (plan scenario 5).
 *
 * The rail's lower bound is not a constant: each morning reaches its own
 * depth of night, the offset where the sun has sunk to star saturation
 * without leaving the painted palette (R7, KTD8). The scene derives it and
 * hands it over with the crossing, so the slider's `min`, the amber fill
 * fraction and the readout all have to move with the date.
 */

import { beforeEach, describe, expect, it } from "vite-plus/test";

import { createLightRail, type LightRail } from "./light-rail.ts";
import { LIGHT_T_MAX } from "./scene.ts";

/** The fixture morning: 14:05 UTC is 7:05 AM in Los Angeles on this date. */
const CROSSING = "2026-09-23T14:05:00.000Z";
const ZONE = "America/Los_Angeles";

describe("light rail bounds (R7, KTD8)", () => {
  let rail: LightRail;
  let slider: HTMLInputElement;
  let track: HTMLElement;
  let readout: HTMLOutputElement;

  const context = (lightTMin: number) => ({
    crossingUtc: CROSSING,
    timeZone: ZONE,
    lightTMin,
  });

  beforeEach(() => {
    rail = createLightRail({ onChange: () => undefined });
    document.body.replaceChildren(rail.element);
    slider = rail.element.querySelector<HTMLInputElement>('input[type="range"]')!;
    // The amber fill fraction lives on the track: the drawn line (.light-line)
    // is the slider's sibling, so the slider's own style cannot carry it.
    track = rail.element.querySelector<HTMLElement>(".rail-track")!;
    readout = rail.element.querySelector("output")!;
  });

  it("takes the slider's lower bound from the morning's own floor", () => {
    rail.setContext(context(-58));
    expect(slider.min).toBe("-58");
    expect(slider.max).toBe(String(LIGHT_T_MAX));

    rail.reflect(-58);
    expect(slider.value).toBe("-58");
    expect(track.style.getPropertyValue("--p")).toBe("0.0%");
    // 58 minutes before 7:05 AM, from the ALMANAC's crossing.
    expect(readout.textContent).toBe("6:07 AM · 58 min before");
  });

  it("re-derives the fill fraction against the current floor", () => {
    rail.setContext(context(-45));
    rail.reflect(-15);
    expect(track.style.getPropertyValue("--p")).toBe("50.0%");
    rail.reflect(LIGHT_T_MAX);
    expect(track.style.getPropertyValue("--p")).toBe("100.0%");

    // A morning that reaches further back moves the whole scale under it.
    rail.setContext(context(-105));
    rail.reflect(-45);
    expect(track.style.getPropertyValue("--p")).toBe("50.0%");
  });

  it("clamps a position left over from a deeper morning", () => {
    rail.setContext(context(-70));
    rail.reflect(-70);
    rail.setContext(context(-30));
    expect(slider.value).toBe("-30");
    expect(readout.textContent).toContain("30 min before");
    expect(track.style.getPropertyValue("--p")).toBe("0.0%");
  });

  it("still names t = 0 first light, whatever the floor is", () => {
    rail.setContext(context(-88));
    rail.reflect(0);
    expect(readout.textContent).toBe("7:05 AM · first light");
    expect(slider.getAttribute("aria-valuetext")).toContain("upper limb");
  });

  it("reads out the relative offset alone with no published crossing", () => {
    rail.setContext({ crossingUtc: null, timeZone: ZONE, lightTMin: -45 });
    rail.reflect(-45);
    expect(readout.textContent).toBe("45 min before");
    expect(slider.min).toBe("-45");
  });
});
