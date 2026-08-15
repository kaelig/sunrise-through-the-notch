/**
 * U10 accessibility automation (R8, R12): axe WCAG 2.2 AA scans of both
 * homepage states, plus a keyboard-only pass over the date scrubber.
 *
 * The two states (KTD9/AE4):
 * - in-window: `/api/verdict` fulfilled with a fixture payload (best/backup
 *   mornings, a score-0 morning, a beyond-forecast morning so the climatology
 *   line renders);
 * - astronomy-only: the route aborted, so the panel falls back to the bundled
 *   almanac.
 *
 * Axe cannot judge SVG contrast (axe-core issue #1819); the silhouette palette
 * is guarded by tests/contrast-tokens.test.ts and docs/a11y-checklist.md.
 */

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import {
  CALENDAR_FEED_PATH,
  FORECAST_HORIZON_DAYS,
  UNOBSTRUCTED_VIEW_CAVEAT,
  type VerdictPayload,
} from "../../src/lib/verdict.ts";

const WCAG_22_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** In-window fixture: best + backup, a score-0 morning, a climatology morning. */
const inWindowPayload: VerdictPayload = {
  generatedAt: "2026-09-14T09:00:00.000Z",
  timeZone: "America/Los_Angeles",
  today: "2026-09-14",
  state: "in-window",
  window: {
    id: "w-2026-09-12",
    firstDate: "2026-09-12",
    lastDate: "2026-10-02",
    peakDate: "2026-09-23",
    peakScore: 98.2,
    dayCount: 21,
  },
  mornings: [
    {
      date: "2026-09-14",
      crossingUtc: "2026-09-14T13:53:00Z",
      crossingLocalTime: "6:53 AM",
      crossingAzimuthDeg: 92.1,
      score: 84,
      timeLabel: "in-the-notch",
      beyondForecast: false,
      outlook: {
        clearnessPercent: 61,
        obscurationPercent: 39,
        tier: "maybe",
        coverage: "full",
        worstPointId: "ridge",
      },
    },
    {
      date: "2026-09-15",
      crossingUtc: "2026-09-15T13:54:00Z",
      crossingLocalTime: "6:54 AM",
      crossingAzimuthDeg: 91.6,
      score: 93,
      timeLabel: "in-the-notch",
      beyondForecast: false,
      outlook: {
        clearnessPercent: 88,
        obscurationPercent: 12,
        tier: "clear-go",
        coverage: "full",
        worstPointId: "midpoint",
      },
    },
    {
      date: "2026-09-16",
      crossingUtc: "2026-09-16T13:55:00Z",
      crossingLocalTime: "6:55 AM",
      crossingAzimuthDeg: 91.1,
      score: 0,
      timeLabel: "clears-the-ridge",
      beyondForecast: false,
      outlook: {
        clearnessPercent: 22,
        obscurationPercent: 78,
        tier: "poor",
        coverage: "partial",
        worstPointId: "viewpoint",
      },
    },
    {
      date: "2026-09-28",
      crossingUtc: "2026-09-28T14:03:00Z",
      crossingLocalTime: "7:03 AM",
      crossingAzimuthDeg: 90.4,
      score: 76,
      timeLabel: "in-the-notch",
      beyondForecast: true,
      outlook: null,
    },
  ],
  bestDate: "2026-09-15",
  backupDate: "2026-09-14",
  recommendation: "go-look",
  headline:
    "Go look: the sun rises in the notch at 6:54 AM on Tuesday, September 15, " +
    "and the forecast looks clear. Backup: Monday, September 14 at 6:53 AM.",
  caveat: UNOBSTRUCTED_VIEW_CAVEAT,
  weatherStatus: "ok",
  forecastHorizonDays: FORECAST_HORIZON_DAYS,
  calendarFeedPath: CALENDAR_FEED_PATH,
};

async function openInWindow(page: Page): Promise<void> {
  await page.route("**/api/verdict", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(inWindowPayload),
    }),
  );
  await page.goto("/");
  // Four fixture mornings rendered = the panel reached its final state.
  await expect(page.locator(".verdict-panel .verdict-morning")).toHaveCount(4);
  // Backup (Sep 14) renders before Best (Sep 15) in chronological order.
  await expect(page.locator(".verdict-morning-flag")).toHaveText([
    "Backup",
    "Best",
  ]);
}

async function openAstronomyOnly(page: Page): Promise<void> {
  await page.route("**/api/verdict", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator(".verdict-panel--astronomy-only")).toBeVisible();
  await expect(page.locator(".verdict-feed-link")).toBeVisible();
}

/** The class of whatever Tab has landed on, for focus-order assertions. */
const focusedClass = (page: Page): Promise<string> =>
  page.evaluate(() => document.activeElement?.className ?? "");

async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(WCAG_22_AA_TAGS)
    .analyze();
  expect(results.violations).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`axe WCAG 2.2 AA, in-window state, ${colorScheme} scheme: zero violations`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await openInWindow(page);
    await expectNoAxeViolations(page);
  });

  test(`axe WCAG 2.2 AA, astronomy-only state, ${colorScheme} scheme: zero violations`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await openAstronomyOnly(page);
    await expectNoAxeViolations(page);
  });

  // The pressed pause toggle is the one control that carries the amber wash
  // behind body ink, so its contrast is scanned in both schemes rather than
  // reasoned about (R8).
  test(`axe WCAG 2.2 AA, sky paused, ${colorScheme} scheme: zero violations`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await openInWindow(page);
    const pause = page.locator(".scrub-pause");
    await pause.click();
    await expect(pause).toHaveAttribute("aria-pressed", "true");
    await expectNoAxeViolations(page);
  });
}

test("scrubber is keyboard-only operable in focus order at 360px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openInWindow(page);

  // Tab traversal: earlier focusable content (the KTD13 validation banner's
  // link, while geometry is unvalidated) may precede the scrubber; tab until
  // its first control, then assert the internal order.
  let reachedScrubber = false;
  for (let i = 0; i < 10 && !reachedScrubber; i += 1) {
    await page.keyboard.press("Tab");
    reachedScrubber = (await focusedClass(page)) === "scrub-slider";
  }
  expect(reachedScrubber, "Tab reaches the morning rail's slider").toBe(true);

  // morning rail -> light rail -> prev -> next -> date picker.
  for (const className of [
    "light-slider",
    "scrub-prev",
    "scrub-next",
    "scrub-picker",
  ]) {
    await page.keyboard.press("Tab");
    expect(await focusedClass(page)).toBe(className);
  }

  // The native date field owns Tab stops of its own (month, day, year), so
  // step out of it before the rest of the row.
  let focused = "scrub-picker";
  for (let i = 0; i < 6 && focused === "scrub-picker"; i += 1) {
    await page.keyboard.press("Tab");
    focused = await focusedClass(page);
  }

  // ...then the jump buttons, with the sky's pause toggle last (R8).
  expect(focused).toBe("scrub-today");
  for (const className of ["scrub-best", "scrub-pause"]) {
    await page.keyboard.press("Tab");
    expect(await focusedClass(page)).toBe(className);
  }

  // Every scrub control keeps a >= 44px hit target at 360px (R8).
  for (const selector of [
    ".scrub-prev",
    ".scrub-next",
    ".scrub-slider",
    ".scrub-picker",
    ".scrub-today",
    ".scrub-best",
    ".scrub-pause",
  ]) {
    const box = await page.locator(selector).boundingBox();
    expect(box, selector).not.toBeNull();
    expect(box!.height, `${selector} height`).toBeGreaterThanOrEqual(44);
    expect(box!.width, `${selector} width`).toBeGreaterThanOrEqual(44);
  }

  // ArrowRight on the slider advances the announced date by one day.
  const slider = page.locator(".scrub-slider");
  const before = await slider.getAttribute("aria-valuetext");
  await page.focus(".scrub-slider");
  await page.keyboard.press("ArrowRight");
  await expect(slider).not.toHaveAttribute("aria-valuetext", before ?? "");

  // The slider announces the date, not a bare index (aria-valuetext).
  const valuetext = await slider.getAttribute("aria-valuetext");
  expect(valuetext).toMatch(/\w+ \d{1,2}, \d{4}/);

  // Mobile-first: no horizontal overflow at 360px.
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
});

test("every ambient motion is pausable, and reduced motion goes live (R8)", async ({
  page,
}) => {
  await openInWindow(page);

  const pause = page.locator(".scrub-pause");
  const staticClouds = page.locator(".clouds.clouds--static");
  const staticStars = page.locator("g.stars.stars--static");
  // The toggle pauses; only the preference switches the animations off.
  const pausedClouds = page.locator(".clouds.clouds--paused");
  const pausedStars = page.locator("g.stars.stars--paused");

  await expect(pause).toBeVisible();
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await expect(staticClouds).toHaveCount(0);
  await expect(pausedClouds).toHaveCount(0);

  // WCAG 2.2.2: one in-page control stops the drift, the twinkle and the
  // shooting stars together, without renaming itself as it goes.
  await pause.click();
  await expect(pause).toHaveAttribute("aria-pressed", "true");
  await expect(pause).toHaveAccessibleName("Pause the sky");
  await expect(pausedClouds).toHaveCount(1);
  await expect(pausedStars).toHaveCount(1);
  await expect(page.locator(".shooting-star")).toHaveCount(0);

  await pause.click();
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await expect(pausedClouds).toHaveCount(0);
  await expect(pausedStars).toHaveCount(0);

  // No reload: switching the OS preference on stills the sky and takes the
  // control off the page, because by then there is nothing left to pause.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(pause).toBeHidden();
  await expect(staticClouds).toHaveCount(1);
  await expect(staticStars).toHaveCount(1);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(pause).toBeVisible();
  await expect(staticClouds).toHaveCount(0);
});
