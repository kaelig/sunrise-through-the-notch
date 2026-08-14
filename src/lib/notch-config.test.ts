import { describe, expect, it } from "vite-plus/test";

import type { NotchCandidate } from "./horizon.ts";
import { parseNotchConfig, resolveNotch } from "./notch-config.ts";

const candidates: NotchCandidate[] = [
  {
    id: "notch-091",
    azimuthLeft: 80.95,
    azimuthRight: 104.4,
    azimuthCenter: 90.65,
    widthDeg: 23.45,
    depthDeg: 0.94889,
    floorElevationDeg: 0.70734,
    distanceKm: 45.69,
  },
];

describe("parseNotchConfig (KTD13 loud-fail)", () => {
  it("accepts a well-formed config", () => {
    expect(parseNotchConfig({ candidateId: "notch-091", validated: false })).toEqual({
      candidateId: "notch-091",
      validated: false,
    });
  });

  it("throws when candidateId is missing", () => {
    expect(() => parseNotchConfig({ validated: true })).toThrow(/candidateId/);
  });

  it("throws when candidateId is not a string", () => {
    expect(() => parseNotchConfig({ candidateId: 91, validated: true })).toThrow(
      /candidateId/,
    );
  });

  it("throws when validated is missing or not a boolean", () => {
    expect(() => parseNotchConfig({ candidateId: "notch-091" })).toThrow(/validated/);
    expect(() =>
      parseNotchConfig({ candidateId: "notch-091", validated: "yes" }),
    ).toThrow(/validated/);
  });

  it("throws on a non-object payload", () => {
    expect(() => parseNotchConfig(null)).toThrow();
    expect(() => parseNotchConfig("notch-091")).toThrow();
    expect(() => parseNotchConfig([])).toThrow();
  });
});

describe("resolveNotch (KTD13 loud-fail)", () => {
  it("resolves the selected candidate", () => {
    const notch = resolveNotch({ candidateId: "notch-091", validated: false }, candidates);
    expect(notch.candidateId).toBe("notch-091");
    expect(notch.azimuthCenter).toBe(90.65);
    expect(notch.widthDeg).toBe(23.45);
    expect(notch.validated).toBe(false);
  });

  it("throws on an unknown candidate id, naming the ids it does know", () => {
    expect(() =>
      resolveNotch({ candidateId: "notch-999", validated: false }, candidates),
    ).toThrow(/notch-999[\s\S]*notch-091/);
  });

  it("throws when the candidate list is empty", () => {
    expect(() => resolveNotch({ candidateId: "notch-091", validated: false }, [])).toThrow();
  });
});
