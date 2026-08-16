// @vitest-environment happy-dom
/**
 * Entry-module wiring tests (U6: R1, R3, R4, KTD7): the fetched verdict's
 * outlook reaches the scene once the payload lands — and never before, and
 * never in the astronomy-only state.
 *
 * The module mounts itself on import, so the first mount (a rejecting fetch)
 * rides the side effect and the second exercises the exported mountApp
 * directly. Reduced motion is stubbed on so the entrance is synchronous and
 * weather applies the moment it arrives.
 */

import { describe, expect, it } from "vite-plus/test";

import almanacJson from "../data/almanac.json";
import { upcomingWindow, zonedDateString, type Almanac } from "./lib/almanac.ts";
import type { VerdictMorning, VerdictPayload } from "./lib/verdict.ts";

const almanac = almanacJson as unknown as Almanac;

/** The date main.ts opens on: the current-or-next window's peak. */
function expectedInitialDate(): string {
  let today = zonedDateString(new Date(), almanac.timeZone);
  if (today < almanac.startDate) today = almanac.startDate;
  if (today > almanac.endDate) today = almanac.endDate;
  return upcomingWindow(almanac, today)?.peakDate ?? today;
}

function morningFor(date: string): VerdictMorning {
  return {
    date,
    crossingUtc: `${date}T14:08:00.000Z`,
    crossingLocalTime: "7:08 AM",
    crossingAzimuthDeg: 90.1,
    score: 96,
    timeLabel: "in-the-notch",
    beyondForecast: false,
    outlook: {
      clearnessPercent: 30,
      obscurationPercent: 70,
      tier: "poor",
      coverage: "full",
      worstPointId: "ridge",
      layers: { lowPercent: 70, midPercent: 40, highPercent: 10 },
    },
  };
}

function payloadFor(date: string): VerdictPayload {
  return {
    generatedAt: "2026-08-15T12:00:00.000Z",
    timeZone: almanac.timeZone,
    today: date,
    state: "in-window",
    window: null,
    mornings: [morningFor(date)],
    horizonDays: [],
    bestDate: date,
    backupDate: null,
    recommendation: "poor",
    headline: "Fixture headline.",
    caveat: "Fixture caveat.",
    weatherStatus: "ok",
    forecastHorizonDays: 10,
    calendarFeedPath: "/calendar.ics",
  };
}

function okFetch(body: unknown): typeof fetch {
  return (async () => ({
    ok: true,
    status: 200,
    json: async () => body,
  })) as unknown as typeof fetch;
}

const rejectedFetch: typeof fetch = (async () => {
  throw new TypeError("network down");
}) as unknown as typeof fetch;

/** Lets the panel's fetch, its ready re-apply, and a scene frame settle. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 60));
}

function cloudLowOp(): number {
  const raw = document.documentElement.style.getPropertyValue("--cloud-low-op");
  return raw === "" ? 0 : Number.parseFloat(raw);
}

// Reduced motion on: the entrance renders at rest synchronously, so weather
// applies as soon as the wiring hands it over instead of after a 5s sweep.
window.matchMedia = ((query: string) => ({
  matches: query.includes("prefers-reduced-motion"),
  addEventListener: () => undefined,
})) as unknown as typeof window.matchMedia;

describe("entry wiring (U6)", () => {
  it("astronomy-only: a failed fetch leaves the painted sky cloudless (R3)", async () => {
    document.body.innerHTML = '<main id="app"></main>';
    globalThis.fetch = rejectedFetch;
    await import("./main.ts");
    await settle();
    expect(cloudLowOp()).toBe(0);
  });

  it("keeps the light rail on the position the scene actually holds (R7)", async () => {
    const { mountApp } = await import("./main.ts");
    globalThis.fetch = rejectedFetch;
    const root = document.createElement("main");
    document.body.replaceChildren(root);
    mountApp(root);
    await settle();

    const picker = document.querySelector<HTMLInputElement>(".scrub-picker")!;
    const light = document.querySelector<HTMLInputElement>(".light-slider")!;
    const pick = (date: string): void => {
      picker.value = date;
      picker.dispatchEvent(new Event("change"));
    };

    // A June morning reaches far back; a September one does not.
    pick("2026-06-21");
    const deep = Number(light.min);
    light.value = light.min;
    light.dispatchEvent(new Event("input"));
    expect(Number(light.value)).toBe(deep);

    // The scene clamps the light up to the shallower morning's floor…
    pick("2026-09-22");
    const shallow = Number(light.min);
    expect(shallow).toBeGreaterThan(deep);
    expect(Number(light.value)).toBe(shallow);

    // …and going back does not un-clamp it. The rail has to show the minute
    // the sky is painting, not the one it was last dragged to.
    pick("2026-06-21");
    expect(Number(light.min)).toBe(deep);
    expect(Number(light.value)).toBe(shallow);
  });

  it("re-applies the scrubbed date once the payload lands, so clouds appear on first load (R1, R4)", async () => {
    const { mountApp } = await import("./main.ts");
    globalThis.fetch = okFetch(payloadFor(expectedInitialDate()));
    const root = document.createElement("main");
    document.body.replaceChildren(root);
    mountApp(root);
    await settle();
    expect(cloudLowOp()).toBeGreaterThan(0);
  });
});
