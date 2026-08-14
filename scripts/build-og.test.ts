import { PNG } from "pngjs";
import { describe, expect, it } from "vite-plus/test";

import type { Almanac, AlmanacNotch } from "../src/lib/almanac.ts";
import type { HorizonProfile } from "../src/lib/horizon.ts";
import { azimuthToX, elevationToY } from "../src/lib/silhouette-path.ts";
import {
  CARD_HEADLINE,
  CARD_HEIGHT,
  CARD_PITCH,
  CARD_WIDTH,
  SCENE_MAPPING,
  buildCardElement,
  deriveCardContent,
  formatWindowRange,
  renderCardPng,
  sceneSvg,
  type CardNode,
} from "./build-og.ts";

/** A synthetic V-notch horizon: high shoulders, a dip centered near 91°. */
const profile: HorizonProfile = {
  azimuthStart: 60,
  azimuthStep: 2,
  elevations: [
    1.8, 1.9, 1.7, 1.8, 1.9, 1.8, 1.7, 1.6, 1.5, 1.3, 1.1, 0.9, 0.8, 0.7, 0.8,
    1.0, 1.2, 1.4, 1.6, 1.7, 1.8, 1.9, 1.8, 1.7, 1.8, 1.9, 1.8, 1.7, 1.8, 1.9, 1.8,
  ],
};

const notch: AlmanacNotch = {
  candidateId: "notch-091",
  azimuthLeft: 81,
  azimuthRight: 104,
  azimuthCenter: 91,
  widthDeg: 23,
  validated: false,
};

/** A fixture almanac with two windows so "next" has a real choice to make. */
function fixtureAlmanac(): Almanac {
  return {
    generatedAt: "2027-01-01T00:00:00.000Z",
    startYear: 2027,
    endYear: 2031,
    startDate: "2027-01-01",
    endDate: "2031-12-31",
    timeZone: "America/Los_Angeles",
    notch,
    windowThreshold: 50,
    windows: [
      {
        id: "w-2027-03-11",
        firstDate: "2027-03-11",
        lastDate: "2027-03-30",
        peakDate: "2027-03-19",
        peakScore: 99.33,
        dayCount: 20,
      },
      {
        id: "w-2027-09-13",
        firstDate: "2027-09-13",
        lastDate: "2027-10-02",
        peakDate: "2027-09-23",
        peakScore: 97.37,
        dayCount: 20,
      },
    ],
    days: [],
  };
}

/** Every text string in a satori element tree, depth-first. */
function collectText(node: CardNode | string): string[] {
  if (typeof node === "string") return [node];
  const children = node.props.children;
  if (children === undefined) return [];
  const list = Array.isArray(children) ? children : [children];
  return list.flatMap((child) => collectText(child));
}

describe("formatWindowRange", () => {
  it("collapses a same-year window to one trailing year", () => {
    expect(formatWindowRange("2027-03-11", "2027-03-30")).toBe(
      "Mar 11 – Mar 30, 2027",
    );
  });

  it("spells both years when the window straddles New Year", () => {
    expect(formatWindowRange("2027-12-28", "2028-01-05")).toBe(
      "Dec 28, 2027 – Jan 5, 2028",
    );
  });
});

describe("deriveCardContent (R16: the NEXT window at build time)", () => {
  it("picks the first window after the build date", () => {
    const content = deriveCardContent(fixtureAlmanac(), "2027-01-15");
    expect(content.dateRange).toBe("Mar 11 – Mar 30, 2027");
    expect(content.headline).toBe(CARD_HEADLINE);
    expect(content.pitch).toBe(CARD_PITCH);
  });

  it("uses the in-progress window when the build clock is inside one", () => {
    const content = deriveCardContent(fixtureAlmanac(), "2027-03-20");
    expect(content.dateRange).toBe("Mar 11 – Mar 30, 2027");
  });

  it("skips past windows", () => {
    const content = deriveCardContent(fixtureAlmanac(), "2027-04-01");
    expect(content.dateRange).toBe("Sep 13 – Oct 2, 2027");
  });

  it("fails loudly when no window remains", () => {
    expect(() => deriveCardContent(fixtureAlmanac(), "2031-12-30")).toThrow(
      /no alignment window/i,
    );
  });
});

describe("card caption (KTD11: weather-independent)", () => {
  const BLOCKLIST = /forecast|cloud|clear|overcast|visibility|weather/i;

  it("carries the next window's dates into the card text", () => {
    const content = deriveCardContent(fixtureAlmanac(), "2027-01-15");
    const element = buildCardElement(sceneSvg(profile, notch), content);
    const text = collectText(element).join(" ");
    expect(text).toContain("Mar 11 – Mar 30, 2027");
    expect(text).toContain(CARD_HEADLINE);
  });

  it("contains no weather or forecast vocabulary anywhere in the text", () => {
    const content = deriveCardContent(fixtureAlmanac(), "2027-01-15");
    const element = buildCardElement(sceneSvg(profile, notch), content);
    for (const text of collectText(element)) {
      expect(text).not.toMatch(BLOCKLIST);
    }
  });

  it("keeps the fixed strings weather-free too", () => {
    expect(CARD_HEADLINE).not.toMatch(BLOCKLIST);
    expect(CARD_PITCH).not.toMatch(BLOCKLIST);
  });
});

describe("sceneSvg (KTD11: the real silhouette, not a redraw)", () => {
  it("embeds the silhouette fill path generated from the profile", () => {
    const svg = sceneSvg(profile, notch);
    // The ridge's first sample (60°, 1.8°) mapped through the scene's viewBox.
    const x0 = azimuthToX(SCENE_MAPPING, 60);
    const y0 = elevationToY(SCENE_MAPPING, 1.8);
    expect(svg).toContain(`M ${x0} ${y0}`);
  });

  it("places the sun disc at the notch center azimuth", () => {
    const svg = sceneSvg(profile, notch);
    const sunX = azimuthToX(SCENE_MAPPING, notch.azimuthCenter);
    expect(svg).toContain(`cx="${sunX}"`);
  });

  it("declares the full card viewBox", () => {
    expect(sceneSvg(profile, notch)).toContain(
      `viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}"`,
    );
  });
});

describe("renderCardPng", () => {
  it("emits a 1200x630 PNG", async () => {
    const content = deriveCardContent(fixtureAlmanac(), "2027-01-15");
    const bytes = await renderCardPng(profile, notch, content);
    const png = PNG.sync.read(Buffer.from(bytes));
    expect(png.width).toBe(CARD_WIDTH);
    expect(png.height).toBe(CARD_HEIGHT);
  });
});
