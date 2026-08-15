import { describe, expect, it, vi } from "vite-plus/test";

import { createVerdictHandler } from "../../netlify/functions/verdict.mts";
import { zonedMidnightUtc, type Almanac, type AlmanacDay } from "./almanac.ts";
import {
  CALENDAR_FEED_PATH,
  UNOBSTRUCTED_VIEW_CAVEAT,
  buildVerdict,
  canonicalDateParam,
  needsForecast,
  selectMornings,
  timeLabelForScore,
} from "./verdict.ts";
import type { PointCloudSeries, SightlineForecast, SightlinePointId } from "./weather.ts";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/**
 * Synthetic March 2026 almanac. Scores form a triangle peaking at 100 on
 * 2026-03-19 falling 7.5 points per day, so the alignment window (score >= 50)
 * runs 2026-03-13..2026-03-25 and 2026-03-21 — peak + 2 — scores exactly 85
 * (AE2's shape). Every crossing is at 13:53 UTC = 06:53 PDT.
 */
function marchAlmanac(): Almanac {
  const pad = (n: number): string => String(n).padStart(2, "0");
  const days: AlmanacDay[] = [];
  for (let d = 1; d <= 31; d += 1) {
    const date = `2026-03-${pad(d)}`;
    const score = Math.max(0, 100 - 7.5 * Math.abs(d - 19));
    days.push({
      date,
      crossingUtc: `${date}T13:53:00.000Z`,
      crossingAzimuthDeg: 90.65 + 0.55 * (d - 19),
      score,
      windowId: score >= 50 ? "w-2026-03-13" : null,
    });
  }
  return {
    generatedAt: "2026-01-01T00:00:00.000Z",
    startYear: 2026,
    endYear: 2030,
    startDate: "2026-01-01",
    endDate: "2030-12-31",
    timeZone: "America/Los_Angeles",
    notch: {
      candidateId: "notch-091",
      azimuthLeft: 80,
      azimuthRight: 101.3,
      azimuthCenter: 90.65,
      widthDeg: 21.3,
      validated: false,
    },
    windowThreshold: 50,
    windows: [
      {
        id: "w-2026-03-13",
        firstDate: "2026-03-13",
        lastDate: "2026-03-25",
        peakDate: "2026-03-19",
        peakScore: 100,
        dayCount: 13,
      },
    ],
    days,
  };
}

function series(
  pointId: SightlinePointId,
  startMs: number,
  hours: number,
  sample: (timeMs: number) => { low: number; mid: number; high: number },
): PointCloudSeries {
  const timesMs: number[] = [];
  const low: number[] = [];
  const mid: number[] = [];
  const high: number[] = [];
  for (let i = 0; i < hours; i += 1) {
    const t = startMs + i * HOUR_MS;
    timesMs.push(t);
    const s = sample(t);
    low.push(s.low);
    mid.push(s.mid);
    high.push(s.high);
  }
  return { pointId, timesMs, low, mid, high };
}

/** A forecast covering [startMs, startMs + days) at all three points. */
function forecastWith(
  startMs: number,
  days: number,
  sample: (timeMs: number) => { low: number; mid: number; high: number },
): SightlineForecast {
  const hours = days * 24;
  return {
    status: "ok",
    points: {
      viewpoint: series("viewpoint", startMs, hours, sample),
      midpoint: series("midpoint", startMs, hours, sample),
      ridge: series("ridge", startMs, hours, sample),
    },
  };
}

const CLEAR = (): { low: number; mid: number; high: number } => ({
  low: 0,
  mid: 0,
  high: 0,
});
/** Obscuration 90 -> clearness 10: bleak, but not a flat tie at zero. */
const OVERCAST = (): { low: number; mid: number; high: number } => ({
  low: 80,
  mid: 10,
  high: 0,
});

const UNAVAILABLE: SightlineForecast = { status: "unavailable", points: {} };
/** What the function shell passes when it skipped the upstream call. */
const UNUSED_FORECAST: SightlineForecast = { status: "ok", points: {} };

/** 2026-03-17 20:00 PDT — the evening before the 2026-03-18 morning. */
const EVENING_BEFORE = new Date("2026-03-18T03:00:00Z");
const MARCH_10_UTC = Date.UTC(2026, 2, 10);

describe("buildVerdict — in-window (AE1, AE2, R6)", () => {
  it("AE1: names a clear window morning and its published time with a go-look verdict", () => {
    // Clear only around the 2026-03-18 crossing; overcast the rest of the window.
    const clearDay = Date.UTC(2026, 2, 18);
    const forecast = forecastWith(MARCH_10_UTC, 16, (t) =>
      t >= clearDay && t < clearDay + DAY_MS ? CLEAR() : OVERCAST(),
    );
    const verdict = buildVerdict({
      now: EVENING_BEFORE,
      almanac: marchAlmanac(),
      forecast,
    });
    expect(verdict.state).toBe("in-window");
    expect(verdict.bestDate).toBe("2026-03-18");
    expect(verdict.recommendation).toBe("go-look");
    const best = verdict.mornings.find((m) => m.date === "2026-03-18");
    expect(best?.crossingLocalTime).toMatch(/6:53/);
    expect(best?.outlook?.tier).toBe("clear-go");
    expect(verdict.headline).toMatch(/6:53/);
    expect(verdict.headline).toMatch(/March 18/);
    expect(verdict.caveat).toBe(UNOBSTRUCTED_VIEW_CAVEAT);
  });

  it("AE2: an overcast peak loses to a clearer day scoring 85, peak becomes the backup", () => {
    // Clear only during 2026-03-21 (peak + 2, score 85); overcast otherwise.
    const clearDay = Date.UTC(2026, 2, 21);
    const forecast = forecastWith(MARCH_10_UTC, 16, (t) =>
      t >= clearDay && t < clearDay + DAY_MS ? CLEAR() : OVERCAST(),
    );
    const verdict = buildVerdict({
      now: EVENING_BEFORE,
      almanac: marchAlmanac(),
      forecast,
    });
    expect(verdict.bestDate).toBe("2026-03-21");
    expect(verdict.backupDate).toBe("2026-03-19");
    expect(verdict.window?.peakDate).toBe("2026-03-19");
  });

  it("covers the next few remaining window mornings, capped", () => {
    const forecast = forecastWith(MARCH_10_UTC, 16, CLEAR);
    const verdict = buildVerdict({
      now: EVENING_BEFORE,
      almanac: marchAlmanac(),
      forecast,
    });
    expect(verdict.mornings.length).toBeGreaterThanOrEqual(3);
    expect(verdict.mornings.length).toBeLessThanOrEqual(5);
    expect(verdict.mornings[0]?.date).toBe("2026-03-18");
  });
});

describe("buildVerdict — degraded weather (AE4, partial)", () => {
  it("AE4: provider unreachable keeps astronomy intact and marks visibility unavailable", () => {
    const verdict = buildVerdict({
      now: EVENING_BEFORE,
      almanac: marchAlmanac(),
      forecast: UNAVAILABLE,
    });
    expect(verdict.weatherStatus).toBe("unavailable");
    expect(verdict.state).toBe("in-window");
    const first = verdict.mornings[0];
    expect(first?.crossingUtc).toBe("2026-03-18T13:53:00.000Z");
    expect(first?.crossingLocalTime).toMatch(/6:53/);
    expect(first?.score).toBeGreaterThan(0);
    expect(first?.outlook).toBeNull();
    // With no forecast the best morning is the best-aligned one.
    expect(verdict.bestDate).toBe("2026-03-19");
    expect(verdict.recommendation).toBe("unknown");
  });

  it("partial data yields viewpoint-only outlooks labeled partial", () => {
    const forecast: SightlineForecast = {
      status: "partial",
      points: {
        viewpoint: series("viewpoint", MARCH_10_UTC, 16 * 24, CLEAR),
      },
    };
    const verdict = buildVerdict({
      now: EVENING_BEFORE,
      almanac: marchAlmanac(),
      forecast,
    });
    expect(verdict.weatherStatus).toBe("partial");
    expect(verdict.mornings[0]?.outlook?.coverage).toBe("partial");
  });
});

describe("buildVerdict — day boundary (KTD9)", () => {
  it("at 23:00 LA the verdict leads with tomorrow", () => {
    // 2026-03-16T06:00Z = 23:00 PDT on 2026-03-15.
    const now = new Date("2026-03-16T06:00:00Z");
    const verdict = buildVerdict({
      now,
      almanac: marchAlmanac(),
      forecast: UNAVAILABLE,
    });
    expect(verdict.today).toBe("2026-03-15");
    expect(verdict.mornings[0]?.date).toBe("2026-03-16");
  });

  it("at 09:00 on a window day the passed morning is dropped", () => {
    // 2026-03-16T16:00Z = 09:00 PDT on 2026-03-16; its 06:53 crossing has passed.
    const now = new Date("2026-03-16T16:00:00Z");
    const verdict = buildVerdict({
      now,
      almanac: marchAlmanac(),
      forecast: UNAVAILABLE,
    });
    expect(verdict.today).toBe("2026-03-16");
    expect(verdict.state).toBe("in-window");
    expect(verdict.mornings[0]?.date).toBe("2026-03-17");
  });
});

describe("buildVerdict — outside a window (R7, seam rule, beyond-forecast)", () => {
  it("seam rule: 5 days out carries next-window copy plus live outlooks", () => {
    // 2026-03-08T20:00Z = 13:00 PDT on 2026-03-08, five days before the window.
    const now = new Date("2026-03-08T20:00:00Z");
    const forecast = forecastWith(Date.UTC(2026, 2, 8), 11, CLEAR);
    const verdict = buildVerdict({ now, almanac: marchAlmanac(), forecast });
    expect(verdict.state).toBe("next-window");
    expect(verdict.window?.firstDate).toBe("2026-03-13");
    expect(verdict.headline).toMatch(/next alignment window/i);
    expect(verdict.calendarFeedPath).toBe(CALENDAR_FEED_PATH);
    expect(verdict.mornings.length).toBeGreaterThan(0);
    for (const morning of verdict.mornings.filter((m) => !m.beyondForecast)) {
      expect(morning.outlook).not.toBeNull();
    }
    expect(verdict.mornings[0]?.outlook?.tier).toBe("clear-go");
  });

  it("flags seam mornings beyond the 10-day horizon instead of faking an outlook", () => {
    // 2026-03-05T00:00Z -> today 2026-03-04; horizon ends 2026-03-15T00:00Z.
    const now = new Date("2026-03-05T00:00:00Z");
    const forecast = forecastWith(Date.UTC(2026, 2, 4), 11, CLEAR);
    const verdict = buildVerdict({ now, almanac: marchAlmanac(), forecast });
    expect(verdict.state).toBe("next-window");
    const byDate = new Map(verdict.mornings.map((m) => [m.date, m]));
    expect(byDate.get("2026-03-13")?.beyondForecast).toBe(false);
    expect(byDate.get("2026-03-14")?.beyondForecast).toBe(false);
    expect(byDate.get("2026-03-15")?.beyondForecast).toBe(true);
    expect(byDate.get("2026-03-15")?.outlook).toBeNull();
  });

  it("far from any window: next-window copy with no live mornings", () => {
    const now = new Date("2026-01-15T20:00:00Z");
    const almanac = marchAlmanac();
    const verdict = buildVerdict({ now, almanac, forecast: UNAVAILABLE });
    expect(verdict.state).toBe("next-window");
    expect(verdict.window?.firstDate).toBe("2026-03-13");
    expect(verdict.mornings).toHaveLength(0);
    expect(needsForecast(almanac, now)).toBe(false);
  });

  it("needsForecast is true when a covered morning sits in the horizon", () => {
    expect(needsForecast(marchAlmanac(), EVENING_BEFORE)).toBe(true);
    expect(needsForecast(marchAlmanac(), new Date("2026-03-05T00:00:00Z"))).toBe(
      true,
    );
  });

  it("R4: needsForecast is true for horizon mornings with no covered window", () => {
    const almanac = marchAlmanac();
    // 2026-03-26 13:00 PDT: the window is over and none is coming, but the
    // next mornings still sit inside the forecast horizon.
    const now = new Date("2026-03-26T20:00:00Z");
    expect(selectMornings(almanac, now).mornings).toHaveLength(0);
    expect(needsForecast(almanac, now)).toBe(true);
  });
});

describe("buildVerdict — horizon days (R4)", () => {
  it("covers every remaining horizon morning, not just the ones it names", () => {
    const forecast = forecastWith(MARCH_10_UTC, 20, CLEAR);
    const verdict = buildVerdict({
      now: EVENING_BEFORE,
      almanac: marchAlmanac(),
      forecast,
    });
    // The verdict names at most five window mornings; the horizon runs past
    // the window's last date (2026-03-25).
    expect(verdict.mornings).toHaveLength(5);
    expect(verdict.horizonDays?.map((day) => day.date)).toEqual([
      "2026-03-18",
      "2026-03-19",
      "2026-03-20",
      "2026-03-21",
      "2026-03-22",
      "2026-03-23",
      "2026-03-24",
      "2026-03-25",
      "2026-03-26",
    ]);
    for (const day of verdict.horizonDays ?? []) {
      expect(day.beyondForecast).toBe(false);
      expect(day.outlook).not.toBeNull();
    }
  });

  it("drops a morning whose crossing passed, and keeps outlooks null when the provider is down", () => {
    // 2026-03-16T16:00Z = 09:00 PDT; that morning's 06:53 crossing is gone.
    const now = new Date("2026-03-16T16:00:00Z");
    const verdict = buildVerdict({
      now,
      almanac: marchAlmanac(),
      forecast: UNAVAILABLE,
    });
    const dates = verdict.horizonDays?.map((day) => day.date);
    expect(dates).not.toContain("2026-03-16");
    expect(dates?.[0]).toBe("2026-03-17");
    expect(dates).toHaveLength(9);
    for (const day of verdict.horizonDays ?? []) {
      expect(day.crossingUtc).not.toBeNull();
      expect(day.outlook).toBeNull();
    }
  });

  it("a date-anchored build carries the horizon with every outlook null", () => {
    const almanac = marchAlmanac();
    // What the function shell passes for a scrubbed date: that date's LA
    // midnight, and a forecast with no points to sample.
    const now = zonedMidnightUtc("2026-03-20", almanac.timeZone);
    const verdict = buildVerdict({ now, almanac, forecast: UNUSED_FORECAST });
    expect(verdict.today).toBe("2026-03-20");
    expect(verdict.horizonDays).toHaveLength(10);
    expect(verdict.horizonDays?.[0]?.date).toBe("2026-03-20");
    expect(verdict.horizonDays?.at(-1)?.date).toBe("2026-03-29");
    for (const day of verdict.horizonDays ?? []) {
      expect(day.outlook).toBeNull();
    }
  });

  it("agrees with the named mornings on a date that appears in both arrays", () => {
    const clearDay = Date.UTC(2026, 2, 18);
    const forecast = forecastWith(MARCH_10_UTC, 16, (t) =>
      t >= clearDay && t < clearDay + DAY_MS ? CLEAR() : OVERCAST(),
    );
    const verdict = buildVerdict({
      now: EVENING_BEFORE,
      almanac: marchAlmanac(),
      forecast,
    });
    const named = verdict.mornings.find((day) => day.date === "2026-03-18");
    const horizon = verdict.horizonDays?.find((day) => day.date === "2026-03-18");
    expect(horizon).toEqual(named);
    expect(horizon?.outlook?.tier).toBe("clear-go");
    expect(horizon?.outlook?.layers).toEqual({
      lowPercent: 0,
      midPercent: 0,
      highPercent: 0,
    });
  });

  it("skips horizon days the almanac does not cover", () => {
    // 2026-03-29T00:00Z = 17:00 PDT on 2026-03-28; the horizon runs into
    // April, which the synthetic almanac does not reach.
    const now = new Date("2026-03-29T00:00:00Z");
    const verdict = buildVerdict({
      now,
      almanac: marchAlmanac(),
      forecast: UNAVAILABLE,
    });
    expect(verdict.horizonDays?.map((day) => day.date)).toEqual([
      "2026-03-29",
      "2026-03-30",
      "2026-03-31",
    ]);
  });

  it("carries an empty horizon when nothing ahead is covered", () => {
    const now = new Date("2026-06-15T20:00:00Z");
    const verdict = buildVerdict({
      now,
      almanac: marchAlmanac(),
      forecast: UNAVAILABLE,
    });
    expect(verdict.state).toBe("no-window");
    expect(verdict.horizonDays).toEqual([]);
  });
});

describe("time labels (KTD9 score-0 wording)", () => {
  it("reserves 'in the notch' for scoring days", () => {
    expect(timeLabelForScore(0)).toBe("clears-the-ridge");
    expect(timeLabelForScore(0.01)).toBe("in-the-notch");
    expect(timeLabelForScore(85)).toBe("in-the-notch");
  });

  it("stamps each morning with its label", () => {
    const verdict = buildVerdict({
      now: EVENING_BEFORE,
      almanac: marchAlmanac(),
      forecast: UNAVAILABLE,
    });
    expect(verdict.mornings[0]?.timeLabel).toBe("in-the-notch");
  });
});

describe("canonicalDateParam (R15)", () => {
  const almanac = marchAlmanac();

  it("accepts a strict in-range ISO calendar date", () => {
    expect(canonicalDateParam("2026-03-20", almanac)).toBe("2026-03-20");
    expect(canonicalDateParam("2030-12-31", almanac)).toBe("2030-12-31");
  });

  it("rejects non-canonical and junk inputs", () => {
    for (const bad of [
      "2026-3-1",
      "tomorrow",
      "1;DROP TABLE",
      "2026-03-20T00:00:00Z",
      "2026-02-30",
      "20260320",
      "",
      " 2026-03-20",
    ]) {
      expect(canonicalDateParam(bad, almanac)).toBeNull();
    }
  });

  it("rejects dates outside the almanac's covered years", () => {
    expect(canonicalDateParam("2025-12-31", almanac)).toBeNull();
    expect(canonicalDateParam("2031-01-01", almanac)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Function shell (netlify/functions/verdict.mts) — R15, KTD8
// ---------------------------------------------------------------------------

/** Open-Meteo-shaped body covering 10 days from 2026-03-18T00:00Z, all clear. */
function openMeteoBody(): unknown {
  const start = Date.UTC(2026, 2, 18) / 1000;
  const hours = 10 * 24;
  const time = Array.from({ length: hours }, (_v, i) => start + i * 3600);
  const zeros = (): number[] => Array.from({ length: hours }, () => 0);
  const location = (): unknown => ({
    hourly: {
      time: [...time],
      cloud_cover_low: zeros(),
      cloud_cover_mid: zeros(),
      cloud_cover_high: zeros(),
    },
  });
  return [location(), location(), location()];
}

function okUpstream(body: unknown = openMeteoBody()): ReturnType<typeof vi.fn> {
  return vi.fn(async () =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

function handlerWith(
  fetchImpl: ReturnType<typeof vi.fn>,
  now: Date = EVENING_BEFORE,
): (request: Request) => Promise<Response> {
  return createVerdictHandler({
    almanac: marchAlmanac(),
    fetchImpl: fetchImpl as unknown as typeof fetch,
    now: () => now,
  });
}

describe("verdict function shell", () => {
  it("serves a verdict with the exact KTD8 success headers", async () => {
    const fetchImpl = okUpstream();
    const handler = handlerWith(fetchImpl);
    const response = await handler(new Request("https://example.test/api/verdict"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Netlify-CDN-Cache-Control")).toBe(
      "public, durable, s-maxage=900, stale-while-revalidate=1800",
    );
    expect(response.headers.get("Netlify-Vary")).toBe("query=date");
    expect(response.headers.get("Content-Type")).toMatch(/application\/json/);
    const payload = (await response.json()) as { state: string; caveat: string };
    expect(payload.state).toBe("in-window");
    expect(payload.caveat).toBe(UNOBSTRUCTED_VIEW_CAVEAT);
  });

  it("R4: the served JSON carries the horizon days and their cloud layers", async () => {
    const handler = handlerWith(okUpstream());
    const response = await handler(new Request("https://example.test/api/verdict"));
    const payload = (await response.json()) as {
      horizonDays?: {
        date: string;
        outlook: { layers?: Record<string, number> } | null;
      }[];
    };
    // The upstream body covers 2026-03-18 onward; 2026-03-17's crossing has
    // already passed at EVENING_BEFORE.
    expect(payload.horizonDays?.map((day) => day.date)).toEqual([
      "2026-03-18",
      "2026-03-19",
      "2026-03-20",
      "2026-03-21",
      "2026-03-22",
      "2026-03-23",
      "2026-03-24",
      "2026-03-25",
      "2026-03-26",
    ]);
    for (const day of payload.horizonDays ?? []) {
      expect(day.outlook?.layers).toEqual({
        lowPercent: 0,
        midPercent: 0,
        highPercent: 0,
      });
    }
  });

  it("R15: rejects malformed and out-of-range dates without any upstream call", async () => {
    for (const bad of ["2026-3-1", "tomorrow", "1;DROP TABLE", "2031-06-01"]) {
      const fetchImpl = okUpstream();
      const handler = handlerWith(fetchImpl);
      const response = await handler(
        new Request(
          `https://example.test/api/verdict?date=${encodeURIComponent(bad)}`,
        ),
      );
      expect(response.status).toBe(400);
      expect(fetchImpl).not.toHaveBeenCalled();
      const text = await response.text();
      expect(text).not.toContain(bad);
      expect(text).not.toContain("DROP");
      const body = JSON.parse(text) as { error: string };
      expect(body.error).toBeTruthy();
    }
  });

  it("R15: a valid non-today date is accepted but served astronomy-only (no upstream call)", async () => {
    const fetchImpl = okUpstream();
    const handler = handlerWith(fetchImpl);
    const response = await handler(
      new Request("https://example.test/api/verdict?date=2026-03-20"),
    );
    expect(response.status).toBe(200);
    // The forecast series only covers the real clock's next days; a scrubbed
    // or deep-linked date can never use it, so the upstream is skipped.
    expect(fetchImpl).not.toHaveBeenCalled();
    const payload = (await response.json()) as { today: string };
    expect(payload.today).toBe("2026-03-20");
  });

  it("an explicit ?date= equal to the real today still fetches upstream", async () => {
    const fetchImpl = okUpstream();
    const handler = handlerWith(fetchImpl);
    // EVENING_BEFORE is 2026-03-18T03:00Z, i.e. 2026-03-17 on the LA calendar.
    const response = await handler(
      new Request("https://example.test/api/verdict?date=2026-03-17"),
    );
    expect(response.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("AE4: provider unreachable still returns HTTP 200 with astronomy intact", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("connect ECONNREFUSED — secret upstream detail");
    });
    const handler = handlerWith(fetchImpl);
    const response = await handler(new Request("https://example.test/api/verdict"));
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain("ECONNREFUSED");
    const payload = JSON.parse(text) as {
      weatherStatus: string;
      mornings: { crossingUtc: string | null }[];
    };
    expect(payload.weatherStatus).toBe("unavailable");
    expect(payload.mornings[0]?.crossingUtc).toBe("2026-03-18T13:53:00.000Z");
  });

  it("degraded responses stay cacheable with the shorter TTL", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("boom");
    });
    const handler = handlerWith(fetchImpl);
    const response = await handler(new Request("https://example.test/api/verdict"));
    expect(response.headers.get("Netlify-CDN-Cache-Control")).toBe(
      "public, durable, s-maxage=300, stale-while-revalidate=1800",
    );
    expect(response.headers.get("Netlify-Vary")).toBe("query=date");
  });

  it("routes NaN/out-of-range upstream values to the degraded path, not a crash", async () => {
    const body = openMeteoBody() as {
      hourly: { cloud_cover_low: unknown[] };
    }[];
    body[2]!.hourly.cloud_cover_low[5] = 150;
    body[1]!.hourly.cloud_cover_low[3] = null;
    const fetchImpl = okUpstream(body);
    const handler = handlerWith(fetchImpl);
    const response = await handler(new Request("https://example.test/api/verdict"));
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      weatherStatus: string;
      mornings: { outlook: { coverage: string } | null }[];
    };
    expect(payload.weatherStatus).toBe("partial");
    expect(payload.mornings[0]?.outlook?.coverage).toBe("partial");
    expect(response.headers.get("Netlify-CDN-Cache-Control")).toContain(
      "s-maxage=300",
    );
  });

  it("skips the upstream call entirely when no morning is within the horizon", async () => {
    const fetchImpl = okUpstream();
    const handler = handlerWith(fetchImpl, new Date("2026-01-15T20:00:00Z"));
    const response = await handler(new Request("https://example.test/api/verdict"));
    expect(response.status).toBe(200);
    expect(fetchImpl).not.toHaveBeenCalled();
    const payload = (await response.json()) as { state: string };
    expect(payload.state).toBe("next-window");
    expect(response.headers.get("Netlify-CDN-Cache-Control")).toContain(
      "s-maxage=900",
    );
  });
});
