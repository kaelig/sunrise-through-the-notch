import { describe, expect, it, vi } from "vite-plus/test";

import {
  FORECAST_DAYS,
  SIGHTLINE_POINTS,
  WEATHER_TIMEOUT_MS,
  fetchSightlineForecast,
  interpolateClouds,
  obscurationPercent,
  openMeteoArchiveUrl,
  openMeteoRequestUrl,
  sightlineOutlook,
  tierForClearness,
  type PointCloudSeries,
  type SightlineForecast,
  type SightlinePointId,
} from "./weather.ts";

const HOUR_MS = 3_600_000;
/** 2026-03-18T06:00:00Z — an arbitrary forecast start. */
const START_MS = Date.UTC(2026, 2, 18, 6);

function hourlyPayload(
  hours: number,
  value: (index: number) => { low: unknown; mid: unknown; high: unknown },
): {
  hourly: {
    time: number[];
    cloud_cover_low: unknown[];
    cloud_cover_mid: unknown[];
    cloud_cover_high: unknown[];
  };
} {
  const time: number[] = [];
  const low: unknown[] = [];
  const mid: unknown[] = [];
  const high: unknown[] = [];
  for (let i = 0; i < hours; i += 1) {
    time.push((START_MS + i * HOUR_MS) / 1000);
    const sample = value(i);
    low.push(sample.low);
    mid.push(sample.mid);
    high.push(sample.high);
  }
  return {
    hourly: {
      time,
      cloud_cover_low: low,
      cloud_cover_mid: mid,
      cloud_cover_high: high,
    },
  };
}

const CLEAR = (): { low: number; mid: number; high: number } => ({
  low: 0,
  mid: 0,
  high: 0,
});

function fetchReturning(body: unknown, status = 200): typeof fetch {
  return vi.fn(async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  ) as unknown as typeof fetch;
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

describe("openMeteoRequestUrl", () => {
  it("batches all three sightline points into one keyless call (KTD7, R11)", () => {
    const url = new URL(openMeteoRequestUrl());
    expect(url.origin + url.pathname).toBe(
      "https://api.open-meteo.com/v1/forecast",
    );
    expect(url.searchParams.get("latitude")).toBe("47.70765,47.7046,47.7015");
    expect(url.searchParams.get("longitude")).toBe(
      "-122.22206,-121.9377,-121.6534",
    );
    expect(url.searchParams.get("hourly")).toBe(
      "cloud_cover_low,cloud_cover_mid,cloud_cover_high",
    );
    expect(url.searchParams.get("forecast_days")).toBe(String(FORECAST_DAYS));
    expect(url.searchParams.get("timezone")).toBe("UTC");
    // No key-shaped parameter anywhere.
    expect(url.search).not.toMatch(/key|token/i);
  });

  it("keeps the hard timeout at ~3 s", () => {
    expect(WEATHER_TIMEOUT_MS).toBe(3000);
    expect(SIGHTLINE_POINTS).toHaveLength(3);
  });
});

describe("openMeteoArchiveUrl", () => {
  it("asks the archive for the same points, variables, and encoding", () => {
    const url = new URL(openMeteoArchiveUrl("2016-03-10", "2016-03-29"));
    expect(url.origin + url.pathname).toBe(
      "https://archive-api.open-meteo.com/v1/archive",
    );
    const forecast = new URL(openMeteoRequestUrl());
    for (const key of ["latitude", "longitude", "hourly", "timezone", "timeformat"]) {
      expect(url.searchParams.get(key)).toBe(forecast.searchParams.get(key));
    }
    expect(url.searchParams.get("start_date")).toBe("2016-03-10");
    expect(url.searchParams.get("end_date")).toBe("2016-03-29");
    expect(url.search).not.toMatch(/key|token/i);
  });
});

describe("fetchSightlineForecast", () => {
  it("parses a healthy three-location response to status ok", async () => {
    const body = [
      hourlyPayload(4, CLEAR),
      hourlyPayload(4, CLEAR),
      hourlyPayload(4, CLEAR),
    ];
    const fetchImpl = fetchReturning(body);
    const forecast = await fetchSightlineForecast(fetchImpl);
    expect(forecast.status).toBe("ok");
    expect(forecast.points.viewpoint?.timesMs[0]).toBe(START_MS);
    expect(forecast.points.midpoint?.low).toHaveLength(4);
    expect(forecast.points.ridge?.high).toHaveLength(4);
  });

  it("aborts at the timeout with no retry (unavailable)", async () => {
    const hanging = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );
    const forecast = await fetchSightlineForecast(
      hanging as unknown as typeof fetch,
      { timeoutMs: 20 },
    );
    expect(forecast.status).toBe("unavailable");
    expect(hanging).toHaveBeenCalledTimes(1);
  });

  it("treats a non-2xx upstream as unavailable with no retry", async () => {
    const fetchImpl = fetchReturning({ error: true }, 500);
    const forecast = await fetchSightlineForecast(fetchImpl);
    expect(forecast.status).toBe("unavailable");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("treats malformed JSON as unavailable", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response("not json at all", { status: 200 }),
    ) as unknown as typeof fetch;
    const forecast = await fetchSightlineForecast(fetchImpl);
    expect(forecast.status).toBe("unavailable");
  });

  it("treats a wrong location count as unavailable", async () => {
    const fetchImpl = fetchReturning([hourlyPayload(4, CLEAR)]);
    const forecast = await fetchSightlineForecast(fetchImpl);
    expect(forecast.status).toBe("unavailable");
  });

  it("drops a point with NaN/null cloud values and reports partial", async () => {
    const body = [
      hourlyPayload(4, CLEAR),
      hourlyPayload(4, CLEAR),
      hourlyPayload(4, (i) => (i === 2 ? { low: null, mid: 0, high: 0 } : CLEAR())),
    ];
    const forecast = await fetchSightlineForecast(fetchReturning(body));
    expect(forecast.status).toBe("partial");
    expect(forecast.points.viewpoint).toBeDefined();
    expect(forecast.points.midpoint).toBeDefined();
    expect(forecast.points.ridge).toBeUndefined();
  });

  it("drops a point with out-of-range cloud values and reports partial", async () => {
    const body = [
      hourlyPayload(4, CLEAR),
      hourlyPayload(4, (i) => (i === 1 ? { low: 150, mid: 0, high: 0 } : CLEAR())),
      hourlyPayload(4, CLEAR),
    ];
    const forecast = await fetchSightlineForecast(fetchReturning(body));
    expect(forecast.status).toBe("partial");
    expect(forecast.points.midpoint).toBeUndefined();
  });

  it("reports unavailable when the viewpoint itself is invalid", async () => {
    const body = [
      hourlyPayload(4, () => ({ low: -5, mid: 0, high: 0 })),
      hourlyPayload(4, CLEAR),
      hourlyPayload(4, CLEAR),
    ];
    const forecast = await fetchSightlineForecast(fetchReturning(body));
    expect(forecast.status).toBe("unavailable");
  });
});

describe("interpolateClouds", () => {
  it("interpolates linearly between the two bracketing hours", () => {
    // Crossing 06:53 between 06:00 (20% cloud) and 07:00 (60%) -> ~55% (plan U6).
    const s = series("viewpoint", START_MS, 2, (t) =>
      t === START_MS ? { low: 20, mid: 10, high: 0 } : { low: 60, mid: 50, high: 100 },
    );
    const crossing = START_MS + 53 * 60_000;
    const sample = interpolateClouds(s, crossing);
    expect(sample).not.toBeNull();
    expect(sample?.lowPercent).toBeCloseTo(55.33, 1);
    expect(sample?.midPercent).toBeCloseTo(45.33, 1);
    expect(sample?.highPercent).toBeCloseTo(88.33, 1);
  });

  it("returns null outside the covered hours", () => {
    const s = series("viewpoint", START_MS, 3, CLEAR);
    expect(interpolateClouds(s, START_MS - 1)).toBeNull();
    expect(interpolateClouds(s, START_MS + 3 * HOUR_MS)).toBeNull();
    expect(interpolateClouds(s, START_MS)).not.toBeNull();
    expect(interpolateClouds(s, START_MS + 2 * HOUR_MS)).not.toBeNull();
  });
});

describe("obscuration and tiers", () => {
  it("computes low + mid + 0.5*high, capped at 100", () => {
    expect(
      obscurationPercent({ lowPercent: 30, midPercent: 20, highPercent: 40 }),
    ).toBe(70);
    expect(
      obscurationPercent({ lowPercent: 80, midPercent: 50, highPercent: 60 }),
    ).toBe(100);
  });

  it("maps clearness to the three tiers", () => {
    expect(tierForClearness(100)).toBe("clear-go");
    expect(tierForClearness(70)).toBe("clear-go");
    expect(tierForClearness(69.99)).toBe("maybe");
    expect(tierForClearness(40)).toBe("maybe");
    expect(tierForClearness(39.99)).toBe("poor");
    expect(tierForClearness(0)).toBe("poor");
  });
});

describe("sightlineOutlook", () => {
  const instant = START_MS + HOUR_MS;

  it("uses the worst of the three points (any opaque layer blocks the view)", () => {
    const forecast: SightlineForecast = {
      status: "ok",
      points: {
        viewpoint: series("viewpoint", START_MS, 4, CLEAR),
        midpoint: series("midpoint", START_MS, 4, () => ({ low: 10, mid: 5, high: 10 })),
        ridge: series("ridge", START_MS, 4, () => ({ low: 30, mid: 20, high: 40 })),
      },
    };
    const outlook = sightlineOutlook(forecast, instant);
    expect(outlook).not.toBeNull();
    expect(outlook?.obscurationPercent).toBe(70);
    expect(outlook?.clearnessPercent).toBe(30);
    expect(outlook?.tier).toBe("poor");
    expect(outlook?.worstPointId).toBe("ridge");
    expect(outlook?.coverage).toBe("full");
  });

  it("attaches the deciding point's interpolated layers (R1)", () => {
    // Half past the hour, so the layers can only be right if they came from
    // the interpolation rather than a raw hourly value.
    const halfPast = START_MS + HOUR_MS + HOUR_MS / 2;
    const forecast: SightlineForecast = {
      status: "ok",
      points: {
        viewpoint: series("viewpoint", START_MS, 4, CLEAR),
        midpoint: series("midpoint", START_MS, 4, () => ({ low: 5, mid: 5, high: 0 })),
        ridge: series("ridge", START_MS, 4, (t) =>
          t <= START_MS + HOUR_MS
            ? { low: 20, mid: 10, high: 0 }
            : { low: 60, mid: 30, high: 80 },
        ),
      },
    };
    const outlook = sightlineOutlook(forecast, halfPast);
    expect(outlook?.worstPointId).toBe("ridge");
    expect(outlook?.layers).toEqual({
      lowPercent: 40,
      midPercent: 20,
      highPercent: 40,
    });
    // The layers are the ones the obscuration was computed from.
    expect(obscurationPercent(outlook!.layers!)).toBe(outlook?.obscurationPercent);
  });

  it("takes layers from the viewpoint when it is the only judged point", () => {
    const forecast: SightlineForecast = {
      status: "partial",
      points: {
        viewpoint: series("viewpoint", START_MS, 4, () => ({
          low: 12,
          mid: 34,
          high: 56,
        })),
        // A ridge series survived validation but partial coverage ignores it.
        ridge: series("ridge", START_MS, 4, () => ({ low: 90, mid: 90, high: 90 })),
      },
    };
    const outlook = sightlineOutlook(forecast, instant);
    expect(outlook?.worstPointId).toBe("viewpoint");
    expect(outlook?.layers).toEqual({
      lowPercent: 12,
      midPercent: 34,
      highPercent: 56,
    });
  });

  it("falls back to a viewpoint-only outlook labeled partial", () => {
    const forecast: SightlineForecast = {
      status: "partial",
      points: { viewpoint: series("viewpoint", START_MS, 4, CLEAR) },
    };
    const outlook = sightlineOutlook(forecast, instant);
    expect(outlook?.coverage).toBe("partial");
    expect(outlook?.tier).toBe("clear-go");
    expect(outlook?.worstPointId).toBe("viewpoint");
  });

  it("returns null when the provider is unavailable", () => {
    const forecast: SightlineForecast = { status: "unavailable", points: {} };
    expect(sightlineOutlook(forecast, instant)).toBeNull();
  });

  it("returns null when any needed point does not cover the instant", () => {
    const forecast: SightlineForecast = {
      status: "ok",
      points: {
        viewpoint: series("viewpoint", START_MS, 4, CLEAR),
        midpoint: series("midpoint", START_MS, 4, CLEAR),
        ridge: series("ridge", START_MS + 6 * HOUR_MS, 4, CLEAR),
      },
    };
    expect(sightlineOutlook(forecast, instant)).toBeNull();
  });
});
