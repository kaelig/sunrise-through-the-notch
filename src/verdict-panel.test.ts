// @vitest-environment happy-dom
/**
 * U7 homepage tests (plan scenarios 1–8): the verdict panel against fixture
 * VerdictPayloads via an injectable fetch, the astronomy-only fallback, the
 * climatology copy rules, inert rendering of hostile strings, and the
 * index.html meta contract.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vite-plus/test";

import type { Almanac } from "./lib/almanac.ts";
import {
  CALENDAR_FEED_PATH,
  UNOBSTRUCTED_VIEW_CAVEAT,
  timeLabelForScore,
  type VerdictMorning,
  type VerdictPayload,
} from "./lib/verdict.ts";
import {
  createVerdictPanel,
  seasonForDate,
  type ClimatologyConfig,
  type VerdictPanel,
} from "./verdict-panel.ts";

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const FIXTURE_HOST = "notch.example.test";

const placeholderClimatology: ClimatologyConfig = {
  spring: { copy: "PLACEHOLDER — owner: compute the spring clear-morning share." },
  fall: { copy: "PLACEHOLDER — owner: compute the fall clear-morning share." },
};

const filledClimatology: ClimatologyConfig = {
  spring: { copy: "Late-March mornings here are clear about one in four." },
  fall: { copy: "Mid-September mornings here are clear about half the time." },
};

/** What `npm run climatology` writes: copy plus counted stats and the matrix. */
const figuredClimatology: ClimatologyConfig = {
  spring: {
    copy:
      "Late-March window mornings here have been clear about one in four — " +
      "10 of 40 mornings, 2016–2017.",
    stats: {
      clearMornings: 10,
      maybeMornings: 6,
      poorMornings: 24,
      countedMornings: 40,
      missingMornings: 1,
      clearShare: 0.25,
      yearsFrom: 2016,
      yearsTo: 2017,
    },
    matrix: { years: [2016, 2017], tiers: ["ccpmp.", "cmppp"] },
  },
  fall: {
    copy:
      "Mid-September window mornings here have been clear about one in three — " +
      "13 of 40 mornings, 2016–2017.",
    stats: {
      clearMornings: 13,
      maybeMornings: 5,
      poorMornings: 22,
      countedMornings: 40,
      missingMornings: 1,
      clearShare: 0.325,
      yearsFrom: 2016,
      yearsTo: 2017,
    },
    matrix: { years: [2016, 2017], tiers: ["ccpmp.", "cmppp"] },
  },
};

function morning(
  date: string,
  score: number,
  overrides: Partial<VerdictMorning> = {},
): VerdictMorning {
  return {
    date,
    crossingUtc: `${date}T14:08:00.000Z`,
    crossingLocalTime: "7:08 AM",
    crossingAzimuthDeg: 90.1,
    score,
    timeLabel: timeLabelForScore(score),
    beyondForecast: false,
    outlook: {
      clearnessPercent: 82,
      obscurationPercent: 18,
      tier: "clear-go",
      coverage: "full",
      worstPointId: "ridge",
    },
    ...overrides,
  };
}

function payload(overrides: Partial<VerdictPayload> = {}): VerdictPayload {
  return {
    generatedAt: "2026-03-16T12:00:00.000Z",
    timeZone: "America/Los_Angeles",
    today: "2026-03-16",
    state: "in-window",
    window: {
      id: "w-2026-03-14",
      firstDate: "2026-03-14",
      lastDate: "2026-03-20",
      peakDate: "2026-03-16",
      peakScore: 96,
      dayCount: 7,
    },
    mornings: [morning("2026-03-16", 96), morning("2026-03-17", 80)],
    bestDate: "2026-03-16",
    backupDate: "2026-03-17",
    recommendation: "go-look",
    headline:
      "Go look: the sun rises in the notch at 7:08 AM on Monday, March 16, and the forecast looks clear. Backup: Tuesday, March 17 at 7:08 AM.",
    caveat: UNOBSTRUCTED_VIEW_CAVEAT,
    weatherStatus: "ok",
    forecastHorizonDays: 10,
    calendarFeedPath: CALENDAR_FEED_PATH,
    ...overrides,
  };
}

/** Mid-June payload: outside any window, seam closed (AE3). */
function nextWindowPayload(): VerdictPayload {
  return payload({
    generatedAt: "2026-06-15T12:00:00.000Z",
    today: "2026-06-15",
    state: "next-window",
    window: {
      id: "w-2026-09-14",
      firstDate: "2026-09-14",
      lastDate: "2026-10-02",
      peakDate: "2026-09-23",
      peakScore: 97.5,
      dayCount: 19,
    },
    mornings: [],
    bestDate: null,
    backupDate: null,
    recommendation: null,
    headline:
      "The next alignment window opens Monday, September 14 and runs through Friday, October 2. Subscribe to the calendar feed to catch it.",
  });
}

/** Minimal almanac for the astronomy-only fallback: one September window. */
const fallbackAlmanac: Almanac = {
  generatedAt: "2026-01-01T00:00:00.000Z",
  startYear: 2026,
  endYear: 2026,
  startDate: "2026-01-01",
  endDate: "2026-12-31",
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
  windows: [
    {
      id: "w-2026-09-14",
      firstDate: "2026-09-14",
      lastDate: "2026-10-02",
      peakDate: "2026-09-23",
      peakScore: 97.5,
      dayCount: 19,
    },
  ],
  days: [],
};

function okFetch(body: unknown): typeof fetch {
  return (async () => ({
    ok: true,
    status: 200,
    json: async () => body,
  })) as unknown as typeof fetch;
}

function failedFetch(status: number): typeof fetch {
  return (async () => ({
    ok: false,
    status,
    json: async () => ({}),
  })) as unknown as typeof fetch;
}

const rejectedFetch: typeof fetch = (async () => {
  throw new TypeError("network down");
}) as unknown as typeof fetch;

async function mountPanel(
  fetchImpl: typeof fetch,
  climatology: ClimatologyConfig = placeholderClimatology,
): Promise<VerdictPanel> {
  const panel = createVerdictPanel({
    almanac: fallbackAlmanac,
    siteHost: FIXTURE_HOST,
    climatology,
    fetchImpl,
    now: () => new Date("2026-06-15T19:00:00.000Z"),
  });
  document.body.replaceChildren(panel.element);
  await panel.ready;
  return panel;
}

/* ------------------------------------------------------------------ */
/* Scenario 1: composition — silhouette anchors, verdict is first copy */
/* ------------------------------------------------------------------ */

describe("homepage composition (R6)", () => {
  it("renders the scene layers before the page copy, with the headlines leading", async () => {
    document.body.innerHTML = '<main id="app"></main>';
    globalThis.fetch = okFetch(payload()) as typeof fetch;
    await import("./main.ts");
    // Let the panel's fetch settle.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const app = document.querySelector("#app")!;
    const children = [...app.children];
    // The scene's fixed layers (sky, blooms, ridge SVG) precede the copy.
    const sceneIndex = children.findIndex((child) =>
      child.classList.contains("scene"),
    );
    const pageIndex = children.findIndex((child) =>
      child.classList.contains("page"),
    );
    expect(sceneIndex).toBeGreaterThanOrEqual(0);
    expect(pageIndex).toBeGreaterThan(sceneIndex);

    // The sky carries the scrubbed morning's sentence…
    const page = children[pageIndex]!;
    const skyHeadline = page.querySelector(".scene-headline")!;
    expect(skyHeadline.textContent).toBeTruthy();

    // …and the verdict panel's first copy line is the verdict headline.
    const panel = page.querySelector(".verdict-panel")!;
    expect(panel).toBeTruthy();
    const first = panel.firstElementChild!;
    expect(first.classList.contains("verdict-headline")).toBe(true);
    expect(first.textContent).toBeTruthy();

    // Reading order: sky headline before the panel (the verdict leads).
    expect(
      skyHeadline.compareDocumentPosition(panel) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

/* ------------------------------------------------------------------ */
/* In-window state                                                     */
/* ------------------------------------------------------------------ */

describe("in-window verdict", () => {
  it("puts the headline first and renders best + backup mornings with times and tiers", async () => {
    const panel = await mountPanel(okFetch(payload()));
    const first = panel.element.firstElementChild!;
    expect(first.classList.contains("verdict-headline")).toBe(true);
    expect(first.textContent).toContain("Go look");

    const items = panel.element.querySelectorAll(".verdict-morning");
    expect(items.length).toBe(2);
    expect(items[0]!.textContent).toContain("7:08 AM");
    expect(items[0]!.textContent).toContain("in the notch");
    expect(items[0]!.querySelector(".verdict-morning-flag")?.textContent).toContain("Best");
    expect(items[1]!.querySelector(".verdict-morning-flag")?.textContent).toContain("Backup");
    expect(items[0]!.querySelector(".verdict-outlook")?.textContent).toContain("clear");
  });

  it("uses clears-the-ridge wording for score-0 mornings (KTD9)", async () => {
    const zero = morning("2026-03-18", 0, { outlook: null });
    const panel = await mountPanel(
      okFetch(payload({ mornings: [morning("2026-03-16", 96), zero], backupDate: "2026-03-18" })),
    );
    const items = panel.element.querySelectorAll(".verdict-morning");
    expect(items[1]!.textContent).toContain("clears the ridge");
    expect(items[1]!.textContent).not.toContain("in the notch");
  });

  it("renders the unobstructed-view caveat (scenario 5)", async () => {
    const panel = await mountPanel(okFetch(payload()));
    expect(panel.element.querySelector(".verdict-caveat")?.textContent).toBe(
      UNOBSTRUCTED_VIEW_CAVEAT,
    );
  });

  it("renders a fallback line for a morning with no outlook that is not beyond-forecast", async () => {
    // The seam case: crossing inside the 10-day horizon but past the end of
    // the provider's series — outlook null, beyondForecast false. A listed
    // morning must never be silent about visibility.
    const seam = morning("2026-03-19", 74, { outlook: null, beyondForecast: false });
    const panel = await mountPanel(
      okFetch(payload({ mornings: [morning("2026-03-16", 96), seam] })),
    );
    const items = panel.element.querySelectorAll(".verdict-morning");
    const outlookLine = items[1]!.querySelector(".verdict-outlook");
    expect(outlookLine?.textContent).toContain("not available");
    expect(items[1]!.textContent).not.toContain("climatology");
  });

  it("labels a degraded weather status", async () => {
    const panel = await mountPanel(okFetch(payload({ weatherStatus: "partial" })));
    expect(panel.element.querySelector(".verdict-visibility")?.textContent).toContain("part");
  });
});

/* ------------------------------------------------------------------ */
/* Scenario 2 (AE3): next-window state                                 */
/* ------------------------------------------------------------------ */

describe("next-window verdict (AE3)", () => {
  it("renders the window dates, duration, peak, and the calendar feed link", async () => {
    const panel = await mountPanel(okFetch(nextWindowPayload()));
    const text = panel.element.textContent!;
    expect(text).toContain("September 14");
    expect(text).toContain("October 2");
    expect(text).toContain("19 mornings");
    expect(text).toContain("September 23");

    const link = panel.element.querySelector<HTMLAnchorElement>(".verdict-feed a")!;
    expect(link.getAttribute("href")).toBe(`https://${FIXTURE_HOST}${CALENDAR_FEED_PATH}`);
    expect(panel.element.querySelector(".verdict-feed")?.textContent).toContain("subscribe");
  });

  it("still renders live outlooks for seam-rule mornings", async () => {
    const seam = nextWindowPayload();
    seam.mornings = [morning("2026-09-14", 88)];
    const panel = await mountPanel(okFetch(seam));
    expect(panel.element.querySelectorAll(".verdict-morning").length).toBe(1);
    expect(panel.element.querySelector(".verdict-outlook")?.textContent).toContain("clear");
  });
});

/* ------------------------------------------------------------------ */
/* Scenarios 3 and 4: climatology copy                                 */
/* ------------------------------------------------------------------ */

describe("climatology copy (R5)", () => {
  const beyond = morning("2026-03-28", 70, { beyondForecast: true, outlook: null });

  it("maps window dates to seasons", () => {
    expect(seasonForDate("2026-03-28")).toBe("spring");
    expect(seasonForDate("2026-09-20")).toBe("fall");
  });

  it("labels beyond-horizon mornings as climatology, never forecast", async () => {
    const panel = await mountPanel(
      okFetch(payload({ mornings: [beyond], bestDate: "2026-03-28", backupDate: null })),
      filledClimatology,
    );
    const element = panel.element.querySelector(".verdict-climatology")!;
    expect(element.textContent!.toLowerCase()).toContain("climatology");
    expect(element.textContent).toContain("one in four");
    expect(element.textContent!.toLowerCase()).not.toContain("forecast");
  });

  it("renders the decorative field of past mornings behind the figures (R5)", async () => {
    // The full form lives in the scene's outlook slot, so mount with targets
    // and scrub to a window morning the payload has no live outlook for.
    const targets = {
      headline: document.createElement("p"),
      dateline: document.createElement("p"),
      scoreNum: document.createElement("b"),
      meter: document.createElement("span"),
      when: document.createElement("p"),
      outlook: document.createElement("div"),
    };
    const panel = createVerdictPanel({
      almanac: fallbackAlmanac,
      siteHost: FIXTURE_HOST,
      climatology: figuredClimatology,
      sceneTargets: targets,
      fetchImpl: okFetch(payload()),
      now: () => new Date("2026-06-15T19:00:00.000Z"),
    });
    await panel.ready;
    panel.setDate("2026-09-20");

    const element = targets.outlook.querySelector(".verdict-climatology")!;
    expect(element.textContent).toContain("13 of 40 mornings");
    // The field folds behind a native disclosure, closed by default so it
    // never pushes the morning and light rails down (progressive disclosure).
    const disclosure = targets.outlook.querySelector<HTMLDetailsElement>(
      ".clim-disclosure",
    )!;
    expect(disclosure.open).toBe(false);
    const summary = disclosure.querySelector(".clim-summary")!;
    expect(summary.textContent).toBe("Show the 41 past mornings");
    // The dot field is decoration: hidden from assistive tech, one dot per
    // historical morning (matrix rows), the copy carrying every figure.
    const field = disclosure.querySelector(".clim-field")!;
    expect(field.getAttribute("aria-hidden")).toBe("true");
    expect(field.querySelectorAll(".clim-year").length).toBe(2);
    expect(field.querySelectorAll(".clim-dot").length).toBe(11);
    expect(field.querySelectorAll(".clim-dot--c").length).toBe(3);
    expect(field.querySelectorAll(".clim-dot--m").length).toBe(2);
    expect(field.querySelectorAll(".clim-dot--p").length).toBe(5);
    // The no-data morning renders as an unclassed socket, not a claim.
    expect(field.querySelectorAll(".clim-dot:not([class*='--'])").length).toBe(1);
  });

  it("compresses figured climatology to one line in grid cells", async () => {
    const panel = await mountPanel(
      okFetch(payload({ mornings: [beyond], bestDate: "2026-03-28", backupDate: null })),
      figuredClimatology,
    );
    const cell = panel.element.querySelector(".m-btn .verdict-climatology")!;
    expect(cell.textContent).toContain("historically clear about one in four");
    // The compact form stays a line: no dot field inside a grid cell.
    expect(cell.querySelector(".clim-field")).toBeNull();
    expect(cell.textContent!.toLowerCase()).not.toContain("forecast");
  });

  it("renders a visible placeholder marker for placeholder copy, no fabricated figures", async () => {
    const panel = await mountPanel(
      okFetch(payload({ mornings: [beyond], bestDate: "2026-03-28", backupDate: null })),
      placeholderClimatology,
    );
    const element = panel.element.querySelector(".verdict-climatology")!;
    const marker = element.querySelector(".verdict-placeholder")!;
    expect(marker).toBeTruthy();
    expect(marker.textContent!.toLowerCase()).toContain("placeholder");
    // The placeholder instruction string itself is not shown as if it were data.
    expect(element.textContent).not.toContain("one in four");
    expect(element.textContent).not.toMatch(/\d+\s*%/);
    expect(element.textContent!.toLowerCase()).not.toContain("forecast");
  });
});

/* ------------------------------------------------------------------ */
/* Scenario 6: fetch failure → astronomy-only render (AE4)             */
/* ------------------------------------------------------------------ */

describe("astronomy-only fallback", () => {
  for (const [name, fetchImpl] of [
    ["network error", rejectedFetch],
    ["non-200 response", failedFetch(500)],
  ] as const) {
    it(`renders window info from the local almanac on ${name}`, async () => {
      const panel = await mountPanel(fetchImpl);
      const first = panel.element.firstElementChild!;
      expect(first.classList.contains("verdict-headline")).toBe(true);
      expect(first.textContent).toContain("September 14");
      expect(first.textContent).toContain("October 2");
      expect(
        panel.element.querySelector(".verdict-visibility")?.textContent!.toLowerCase(),
      ).toContain("unavailable");
      const link = panel.element.querySelector<HTMLAnchorElement>(".verdict-feed a")!;
      expect(link.getAttribute("href")).toBe(`https://${FIXTURE_HOST}${CALENDAR_FEED_PATH}`);
      expect(panel.element.querySelector(".verdict-caveat")?.textContent).toBe(
        UNOBSTRUCTED_VIEW_CAVEAT,
      );
    });
  }

  it("falls back on a malformed payload body", async () => {
    const panel = await mountPanel(okFetch({ nonsense: true }));
    expect(panel.element.querySelector(".verdict-visibility")?.textContent!.toLowerCase()).toContain(
      "unavailable",
    );
  });

  it("falls back when horizonDays is there but is not a list", async () => {
    // A string iterates as characters rather than failing, so the panel would
    // read a horizon of single letters instead of mornings. It has to be a
    // list or absent — anything else is a payload we do not understand.
    const panel = await mountPanel(
      okFetch({ ...payload(), horizonDays: "bogus" }),
    );
    expect(panel.element.querySelector(".verdict-visibility")?.textContent!.toLowerCase()).toContain(
      "unavailable",
    );
    expect(panel.getMorning("2026-03-16")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Scenario 7: hostile payload strings render inert                    */
/* ------------------------------------------------------------------ */

describe("hostile strings", () => {
  it("renders markup in payload strings as inert text", async () => {
    const hostile = '<img src=x onerror="document.title=\'pwned\'">';
    const panel = await mountPanel(
      okFetch(
        payload({
          headline: hostile,
          caveat: `caveat ${hostile}`,
          mornings: [morning("2026-03-16", 96, { crossingLocalTime: hostile })],
        }),
      ),
    );
    expect(panel.element.querySelector("img")).toBeNull();
    expect(panel.element.querySelector(".verdict-headline")?.textContent).toBe(hostile);
    expect(document.title).not.toBe("pwned");
  });

  it("ignores a non-path calendarFeedPath", async () => {
    const seam = nextWindowPayload();
    // eslint-disable-next-line no-script-url
    seam.calendarFeedPath = "javascript:alert(1)";
    const panel = await mountPanel(okFetch(seam));
    const link = panel.element.querySelector<HTMLAnchorElement>(".verdict-feed a")!;
    expect(link.getAttribute("href")).toBe(`https://${FIXTURE_HOST}${CALENDAR_FEED_PATH}`);
  });
});

/* ------------------------------------------------------------------ */
/* U6: the scrubbed date's morning, for the scene's weather (R1, R4)   */
/* ------------------------------------------------------------------ */

describe("getMorning (U6: R1, R4, KTD7)", () => {
  it("finds a named window morning", async () => {
    const panel = await mountPanel(okFetch(payload()));
    expect(panel.getMorning("2026-03-16")?.score).toBe(96);
  });

  it("falls back to the horizon days", async () => {
    const horizon = morning("2026-03-22", 12);
    const panel = await mountPanel(okFetch(payload({ horizonDays: [horizon] })));
    expect(panel.getMorning("2026-03-22")?.outlook?.clearnessPercent).toBe(82);
  });

  it("prefers the named morning when a date appears in both arrays", async () => {
    const twin = morning("2026-03-16", 41);
    const panel = await mountPanel(okFetch(payload({ horizonDays: [twin] })));
    expect(panel.getMorning("2026-03-16")?.score).toBe(96);
  });

  it("returns null for a date the payload does not cover", async () => {
    const panel = await mountPanel(
      okFetch(payload({ horizonDays: [morning("2026-03-22", 12)] })),
    );
    expect(panel.getMorning("2027-01-01")).toBeNull();
  });

  it("tolerates a stale payload without horizonDays at all (AE4)", async () => {
    const panel = await mountPanel(okFetch(payload()));
    expect(panel.getMorning("2026-03-22")).toBeNull();
  });

  it("returns null for every date in the astronomy-only state", async () => {
    const panel = await mountPanel(rejectedFetch);
    expect(panel.getMorning("2026-03-16")).toBeNull();
    expect(panel.getMorning("2026-09-23")).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Scenario 8: index.html meta contract                                */
/* ------------------------------------------------------------------ */

describe("index.html meta (R16, R17)", () => {
  const html = readFileSync(join(process.cwd(), "index.html"), "utf8");

  it("keeps the permanent noindex directive (R17)", () => {
    expect(html).toMatch(/<meta\s+name="robots"\s+content="noindex"\s*\/?>/);
  });

  it("advertises the social card via OG/twitter meta (R16)", () => {
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toMatch(/property="og:image"[^>]*content="[^"]*\/social-card\.png"/);
    expect(html).toMatch(/property="og:image:width"[^>]*content="1200"/);
    expect(html).toMatch(/property="og:image:height"[^>]*content="630"/);
    expect(html).toMatch(/name="twitter:card"[^>]*content="summary_large_image"/);
  });
});
