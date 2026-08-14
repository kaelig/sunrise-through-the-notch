import { describe, expect, it } from "vite-plus/test";

import {
  LOS_ANGELES_TIME_ZONE,
  almanacDay,
  buildAlmanac,
  enumerateCalendarDates,
  maxDailyDriftNearWindows,
  nextWindowAfter,
  upcomingWindow,
  windowById,
  windowContaining,
  zonedDateString,
  zonedMidnightUtc,
  type AlmanacNotch,
  type CrossingSupplier,
} from "./almanac.ts";

const DAY_MS = 86_400_000;

function notch(center: number, halfWidth: number): AlmanacNotch {
  return {
    candidateId: `notch-${Math.round(center)}`,
    azimuthLeft: center - halfWidth,
    azimuthRight: center + halfWidth,
    azimuthCenter: center,
    widthDeg: halfWidth * 2,
    validated: false,
  };
}

/**
 * Stand-in for the real astronomy: a sinusoidal annual sweep of the sunrise
 * azimuth that touches 90° at the equinoxes and swings ±33° at the solstices.
 * Deterministic, so window dates are a pure function of the notch geometry.
 */
function syntheticSweep(): CrossingSupplier {
  const epoch = Date.UTC(2026, 0, 1);
  return (date, searchStartUtc) => {
    const dayIndex = (Date.UTC(
      Number(date.slice(0, 4)),
      Number(date.slice(5, 7)) - 1,
      Number(date.slice(8, 10)),
    ) - epoch) / DAY_MS;
    const phase = (2 * Math.PI * (dayIndex - 78)) / 365.25;
    return {
      crossingUtc: new Date(searchStartUtc.getTime() + 14 * 3_600_000).toISOString(),
      azimuthDeg: 90 - 33 * Math.sin(phase),
    };
  };
}

function daysBetween(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY_MS;
}

describe("calendar helpers (KTD9: America/Los_Angeles day boundary)", () => {
  it("names the project time zone", () => {
    expect(LOS_ANGELES_TIME_ZONE).toBe("America/Los_Angeles");
  });

  it("enumerates every calendar date inclusive, leap years included", () => {
    const dates = enumerateCalendarDates("2028-02-27", "2028-03-02");
    expect(dates).toEqual([
      "2028-02-27",
      "2028-02-28",
      "2028-02-29",
      "2028-03-01",
      "2028-03-02",
    ]);
  });

  it("resolves LA midnight to the right UTC instant on both sides of DST", () => {
    expect(zonedMidnightUtc("2026-01-15", LOS_ANGELES_TIME_ZONE).toISOString()).toBe(
      "2026-01-15T08:00:00.000Z",
    );
    expect(zonedMidnightUtc("2026-07-15", LOS_ANGELES_TIME_ZONE).toISOString()).toBe(
      "2026-07-15T07:00:00.000Z",
    );
    // Spring-forward morning: midnight is still PST.
    expect(zonedMidnightUtc("2026-03-08", LOS_ANGELES_TIME_ZONE).toISOString()).toBe(
      "2026-03-08T08:00:00.000Z",
    );
  });

  it("maps a UTC instant back to its LA calendar date", () => {
    expect(
      zonedDateString(new Date("2026-01-16T07:59:00Z"), LOS_ANGELES_TIME_ZONE),
    ).toBe("2026-01-15");
    expect(
      zonedDateString(new Date("2026-01-16T08:01:00Z"), LOS_ANGELES_TIME_ZONE),
    ).toBe("2026-01-16");
  });
});

describe("buildAlmanac span (KTD4)", () => {
  const almanac = buildAlmanac({
    startYear: 2026,
    endYear: 2030,
    notch: notch(90, 5),
    crossingFor: syntheticSweep(),
    generatedAt: new Date("2026-08-14T12:00:00Z"),
  });

  it("covers build year through build year + 4 with no missing days", () => {
    // 2026-2030 inclusive: 365 + 365 + 366 (2028) + 365 + 365
    expect(almanac.days).toHaveLength(1826);
    expect(almanac.days[0]!.date).toBe("2026-01-01");
    expect(almanac.days.at(-1)!.date).toBe("2030-12-31");
    for (let i = 1; i < almanac.days.length; i += 1) {
      expect(daysBetween(almanac.days[i - 1]!.date, almanac.days[i]!.date)).toBe(1);
    }
  });

  it("gives the leap day 2028-02-29 an entry with a score", () => {
    const leap = almanacDay(almanac, "2028-02-29");
    expect(leap).toBeDefined();
    expect(typeof leap!.score).toBe("number");
    expect(leap!.crossingUtc).not.toBeNull();
    expect(leap!.crossingAzimuthDeg).not.toBeNull();
  });

  it("records the selected notch and threshold as build metadata", () => {
    expect(almanac.notch.candidateId).toBe("notch-90");
    expect(almanac.notch.validated).toBe(false);
    expect(almanac.startDate).toBe("2026-01-01");
    expect(almanac.endDate).toBe("2030-12-31");
    expect(almanac.windowThreshold).toBe(50);
    expect(almanac.generatedAt).toBe("2026-08-14T12:00:00.000Z");
  });

  it("stamps every window day with its window id and leaves the rest null", () => {
    for (const window of almanac.windows) {
      expect(almanacDay(almanac, window.firstDate)!.windowId).toBe(window.id);
      expect(almanacDay(almanac, window.peakDate)!.windowId).toBe(window.id);
    }
    const outside = almanac.days.filter((day) => day.score < 50);
    expect(outside.every((day) => day.windowId === null)).toBe(true);
  });

  it("records days with no crossing as score 0 with null fields", () => {
    const blind = buildAlmanac({
      startYear: 2026,
      endYear: 2026,
      notch: notch(90, 5),
      crossingFor: () => null,
      generatedAt: new Date("2026-08-14T12:00:00Z"),
    });
    expect(blind.days).toHaveLength(365);
    expect(blind.days[0]!.crossingUtc).toBeNull();
    expect(blind.days[0]!.crossingAzimuthDeg).toBeNull();
    expect(blind.days[0]!.score).toBe(0);
    expect(blind.windows).toEqual([]);
  });
});

describe("windows follow the geometry, not the calendar (AE5)", () => {
  const dueEast = buildAlmanac({
    startYear: 2026,
    endYear: 2026,
    notch: notch(90, 2),
    crossingFor: syntheticSweep(),
    generatedAt: new Date("2026-08-14T12:00:00Z"),
  });
  const offset = buildAlmanac({
    startYear: 2026,
    endYear: 2026,
    notch: notch(100, 2),
    crossingFor: syntheticSweep(),
    generatedAt: new Date("2026-08-14T12:00:00Z"),
  });

  it("puts the due-east notch's windows on the equinoxes", () => {
    expect(dueEast.windows).toHaveLength(2);
    // The synthetic sweep crosses 90° a few days off the true equinoxes; what
    // matters is that a due-east notch peaks there at all.
    expect(daysBetween(dueEast.windows[0]!.peakDate, "2026-03-20")).toBeLessThan(5);
    expect(daysBetween(dueEast.windows[1]!.peakDate, "2026-09-22")).toBeLessThan(5);
  });

  it("moves the windows when the notch moves, away from the equinox dates", () => {
    expect(offset.windows).toHaveLength(2);
    expect(daysBetween(offset.windows[0]!.peakDate, "2026-03-20")).toBeGreaterThan(10);
    expect(daysBetween(offset.windows[1]!.peakDate, "2026-09-22")).toBeGreaterThan(10);
  });

  it("shares no morning between the two geometries' windows", () => {
    const dueEastDays = new Set(
      dueEast.days.filter((day) => day.windowId !== null).map((day) => day.date),
    );
    const offsetDays = offset.days
      .filter((day) => day.windowId !== null)
      .map((day) => day.date);
    expect(offsetDays.length).toBeGreaterThan(0);
    expect(offsetDays.some((date) => dueEastDays.has(date))).toBe(false);
  });

  it("measures the day-to-day drift near the windows", () => {
    const drift = maxDailyDriftNearWindows(dueEast);
    expect(drift).toBeGreaterThan(0.4);
    expect(drift).toBeLessThan(0.8);
  });
});

describe("almanac queries", () => {
  const almanac = buildAlmanac({
    startYear: 2026,
    endYear: 2026,
    notch: notch(90, 2),
    crossingFor: syntheticSweep(),
    generatedAt: new Date("2026-08-14T12:00:00Z"),
  });
  const first = almanac.windows[0]!;
  const second = almanac.windows[1]!;

  it("finds a day, or undefined outside the span", () => {
    expect(almanacDay(almanac, "2026-06-01")!.date).toBe("2026-06-01");
    expect(almanacDay(almanac, "2031-06-01")).toBeUndefined();
  });

  it("finds a window by id", () => {
    expect(windowById(almanac, first.id)).toEqual(first);
    expect(windowById(almanac, "w-1999-01-01")).toBeUndefined();
  });

  it("finds the window containing a date", () => {
    expect(windowContaining(almanac, first.peakDate)).toEqual(first);
    expect(windowContaining(almanac, "2026-06-01")).toBeUndefined();
  });

  it("finds the next window strictly after a date", () => {
    expect(nextWindowAfter(almanac, "2026-01-01")).toEqual(first);
    expect(nextWindowAfter(almanac, first.lastDate)).toEqual(second);
    expect(nextWindowAfter(almanac, "2026-12-31")).toBeUndefined();
  });

  it("prefers the window in progress over the next one", () => {
    expect(upcomingWindow(almanac, first.peakDate)).toEqual(first);
    expect(upcomingWindow(almanac, "2026-06-01")).toEqual(second);
  });
});
