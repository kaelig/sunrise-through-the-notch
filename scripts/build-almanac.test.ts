import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { loadNotchSelection, serializeAlmanac } from "./build-almanac.ts";
import { buildAlmanac } from "../src/lib/almanac.ts";

const candidates = [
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

const roots: string[] = [];

/** A throwaway project root holding config/notch.json and data/candidates.json. */
function fakeRoot(notchJson: string, candidatesJson = JSON.stringify(candidates)): string {
  const root = mkdtempSync(join(tmpdir(), "almanac-build-"));
  roots.push(root);
  mkdirSync(join(root, "config"));
  mkdirSync(join(root, "data"));
  writeFileSync(join(root, "config", "notch.json"), notchJson);
  writeFileSync(join(root, "data", "candidates.json"), candidatesJson);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("loadNotchSelection (KTD13: a wrong notch must be impossible)", () => {
  it("resolves the committed selection into notch geometry", () => {
    const root = fakeRoot(JSON.stringify({ candidateId: "notch-091", validated: false }));
    expect(loadNotchSelection(root)).toEqual({
      candidateId: "notch-091",
      azimuthLeft: 80.95,
      azimuthRight: 104.4,
      azimuthCenter: 90.65,
      widthDeg: 23.45,
      validated: false,
    });
  });

  it("fails on an unknown candidate id", () => {
    const root = fakeRoot(JSON.stringify({ candidateId: "notch-042", validated: true }));
    expect(() => loadNotchSelection(root)).toThrow(/notch-042/);
  });

  it("fails on a missing field", () => {
    const root = fakeRoot(JSON.stringify({ candidateId: "notch-091" }));
    expect(() => loadNotchSelection(root)).toThrow(/validated/);
  });

  it("fails on unparseable JSON", () => {
    const root = fakeRoot("{ candidateId: notch-091 }");
    expect(() => loadNotchSelection(root)).toThrow(/invalid JSON/);
  });

  it("fails when config/notch.json is absent", () => {
    const root = mkdtempSync(join(tmpdir(), "almanac-build-"));
    roots.push(root);
    expect(() => loadNotchSelection(root)).toThrow(/missing/);
  });

  it("fails when the candidate list is malformed", () => {
    const root = fakeRoot(
      JSON.stringify({ candidateId: "notch-091", validated: false }),
      JSON.stringify([{ id: "notch-091", azimuthLeft: "east" }]),
    );
    expect(() => loadNotchSelection(root)).toThrow(/azimuthLeft/);
  });
});

describe("serializeAlmanac", () => {
  it("emits newline-terminated JSON that round-trips", () => {
    const almanac = buildAlmanac({
      startYear: 2026,
      endYear: 2026,
      notch: {
        candidateId: "notch-091",
        azimuthLeft: 80.95,
        azimuthRight: 104.4,
        azimuthCenter: 90.65,
        widthDeg: 23.45,
        validated: false,
      },
      crossingFor: (_date, searchStartUtc) => ({
        crossingUtc: searchStartUtc.toISOString(),
        azimuthDeg: 90.65,
      }),
      generatedAt: new Date("2026-08-14T12:00:00Z"),
    });
    const text = serializeAlmanac(almanac);
    expect(text.endsWith("\n")).toBe(true);
    expect(JSON.parse(text)).toEqual(almanac);
  });
});
