/**
 * The ?sky rendering-test override: presets and explicit triples become the
 * same outlook shape the verdict produces — same obscuration math, same tiers
 * — and anything unparseable means no override, never a guessed sky.
 */

import { describe, expect, it } from "vite-plus/test";

import { SKY_PRESETS, skyOverrideFromSearch } from "./sky-test.ts";
import { obscurationPercent, tierForClearness } from "./weather.ts";

describe("skyOverrideFromSearch", () => {
  it("returns null without a sky parameter", () => {
    expect(skyOverrideFromSearch("")).toBeNull();
    expect(skyOverrideFromSearch("?other=1")).toBeNull();
  });

  it("resolves presets, case-insensitively", () => {
    const outlook = skyOverrideFromSearch("?sky=Overcast")!;
    expect(outlook.layers).toEqual(SKY_PRESETS["overcast"]);
    expect(outlook.coverage).toBe("full");
  });

  it("derives the outlook with the live math, not invented numbers", () => {
    const outlook = skyOverrideFromSearch("?sky=marine")!;
    const sample = SKY_PRESETS["marine"]!;
    expect(outlook.obscurationPercent).toBe(obscurationPercent(sample));
    expect(outlook.clearnessPercent).toBe(100 - outlook.obscurationPercent);
    expect(outlook.tier).toBe(tierForClearness(outlook.clearnessPercent));
  });

  it("parses an explicit low,mid,high triple, clamped to 0–100", () => {
    const outlook = skyOverrideFromSearch("?sky=45, 35 ,25")!;
    expect(outlook.layers).toEqual({
      lowPercent: 45,
      midPercent: 35,
      highPercent: 25,
    });
    expect(skyOverrideFromSearch("?sky=120,-5,50")!.layers).toEqual({
      lowPercent: 100,
      midPercent: 0,
      highPercent: 50,
    });
  });

  it("treats anything unparseable as no override", () => {
    expect(skyOverrideFromSearch("?sky=")).toBeNull();
    expect(skyOverrideFromSearch("?sky=drizzle")).toBeNull();
    expect(skyOverrideFromSearch("?sky=10,20")).toBeNull();
    expect(skyOverrideFromSearch("?sky=10,20,30,40")).toBeNull();
    expect(skyOverrideFromSearch("?sky=a,b,c")).toBeNull();
  });
});
