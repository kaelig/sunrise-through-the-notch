/**
 * Open-Meteo sightline weather client (R1, R4, R11, KTD7).
 *
 * One batched, keyless call fetches hourly cloud-cover layers for three points
 * along the line of sight — the viewpoint, the sightline midpoint, and the
 * ridge anchor — because any opaque layer anywhere along the path blocks the
 * view. Everything except `fetchSightlineForecast` is pure; the fetch itself
 * takes an injected `fetch` so tests and the function shell control I/O. An
 * outlook keeps the deciding point's layer sample, which is what the scene
 * draws its sky from (R1).
 *
 * Hardening (plan U6): a hard ~3 s timeout with no retry, and every upstream
 * cloud value range-checked. A point with malformed data drops out of the
 * forecast (degrading to viewpoint-only), and a malformed response degrades the
 * whole forecast — never a crash, never a bogus number.
 */

export type SightlinePointId = "viewpoint" | "midpoint" | "ridge";

export interface SightlinePoint {
  id: SightlinePointId;
  latitude: number;
  longitude: number;
}

/** The three sampled points along the sightline, viewpoint first (KTD7). */
export const SIGHTLINE_POINTS: readonly SightlinePoint[] = [
  { id: "viewpoint", latitude: 47.70765, longitude: -122.22206 },
  { id: "midpoint", latitude: 47.7046, longitude: -121.9377 },
  { id: "ridge", latitude: 47.7015, longitude: -121.6534 },
];

/** Reliable forecast horizon requested from the provider (R4). */
export const FORECAST_DAYS = 10;

/** Hard upstream timeout; there is no retry. */
export const WEATHER_TIMEOUT_MS = 3000;

const OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast";

/** Same provider, same variables, but the ERA5 reanalysis of past mornings. */
const OPEN_METEO_ARCHIVE_ENDPOINT = "https://archive-api.open-meteo.com/v1/archive";

/** The layer variables and encoding shared by the forecast and archive URLs. */
function setSharedParams(url: URL): void {
  url.searchParams.set(
    "latitude",
    SIGHTLINE_POINTS.map((point) => point.latitude).join(","),
  );
  url.searchParams.set(
    "longitude",
    SIGHTLINE_POINTS.map((point) => point.longitude).join(","),
  );
  url.searchParams.set("hourly", "cloud_cover_low,cloud_cover_mid,cloud_cover_high");
  url.searchParams.set("timezone", "UTC");
  // Unix timestamps remove any ISO-string time zone ambiguity in parsing.
  url.searchParams.set("timeformat", "unixtime");
}

/** The single batched Open-Meteo request URL (keyless, R11). */
export function openMeteoRequestUrl(): string {
  const url = new URL(OPEN_METEO_ENDPOINT);
  setSharedParams(url);
  url.searchParams.set("forecast_days", String(FORECAST_DAYS));
  return url.toString();
}

/**
 * The batched archive request for past mornings, `startDate`..`endDate`
 * inclusive (YYYY-MM-DD, UTC days). Used by the climatology build, never at
 * runtime — the live functions only ever ask about the forecast.
 */
export function openMeteoArchiveUrl(startDate: string, endDate: string): string {
  const url = new URL(OPEN_METEO_ARCHIVE_ENDPOINT);
  setSharedParams(url);
  url.searchParams.set("start_date", startDate);
  url.searchParams.set("end_date", endDate);
  return url.toString();
}

/** Cloud cover by layer at one instant, percent. */
export interface CloudSample {
  lowPercent: number;
  midPercent: number;
  highPercent: number;
}

/** Validated hourly cloud series for one sightline point. */
export interface PointCloudSeries {
  pointId: SightlinePointId;
  /** Hour instants, epoch milliseconds UTC, ascending. */
  timesMs: number[];
  low: number[];
  mid: number[];
  high: number[];
}

/**
 * - `ok`: all three points validated.
 * - `partial`: the viewpoint validated but at least one other point did not.
 * - `unavailable`: the provider failed, or even the viewpoint is unusable.
 */
export type ForecastStatus = "ok" | "partial" | "unavailable";

export interface SightlineForecast {
  status: ForecastStatus;
  /** Only points whose data validated appear here. */
  points: Partial<Record<SightlinePointId, PointCloudSeries>>;
}

const UNAVAILABLE_FORECAST: SightlineForecast = {
  status: "unavailable",
  points: {},
};

function isCloudPercent(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Validates one location's hourly block into a series, or null if anything —
 * shape, lengths, times, or a single cloud value — is off.
 */
function validatePoint(
  pointId: SightlinePointId,
  location: unknown,
): PointCloudSeries | null {
  if (typeof location !== "object" || location === null) return null;
  const hourly = (location as { hourly?: unknown }).hourly;
  if (typeof hourly !== "object" || hourly === null) return null;
  const block = hourly as {
    time?: unknown;
    cloud_cover_low?: unknown;
    cloud_cover_mid?: unknown;
    cloud_cover_high?: unknown;
  };
  const { time } = block;
  const low = block.cloud_cover_low;
  const mid = block.cloud_cover_mid;
  const high = block.cloud_cover_high;
  if (
    !Array.isArray(time) ||
    !Array.isArray(low) ||
    !Array.isArray(mid) ||
    !Array.isArray(high)
  ) {
    return null;
  }
  const length = time.length;
  if (length < 2) return null;
  if (low.length !== length || mid.length !== length || high.length !== length) {
    return null;
  }
  const timesMs: number[] = [];
  for (let i = 0; i < length; i += 1) {
    const seconds = time[i];
    if (!isFiniteNumber(seconds)) return null;
    const ms = seconds * 1000;
    const previous = timesMs[i - 1];
    if (previous !== undefined && ms <= previous) return null;
    timesMs.push(ms);
    if (!isCloudPercent(low[i]) || !isCloudPercent(mid[i]) || !isCloudPercent(high[i])) {
      return null;
    }
  }
  return {
    pointId,
    timesMs,
    low: low as number[],
    mid: mid as number[],
    high: high as number[],
  };
}

export interface FetchForecastOptions {
  /** Defaults to WEATHER_TIMEOUT_MS. */
  timeoutMs?: number;
}

/**
 * Fetches and validates the batched three-point forecast. Never throws: any
 * failure — timeout, HTTP error, malformed body — comes back as status
 * `unavailable`. Exactly one upstream call is made; there is no retry.
 */
export async function fetchSightlineForecast(
  fetchImpl: typeof fetch,
  options: FetchForecastOptions = {},
): Promise<SightlineForecast> {
  const { timeoutMs = WEATHER_TIMEOUT_MS } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let body: unknown;
  try {
    const response = await fetchImpl(openMeteoRequestUrl(), {
      signal: controller.signal,
    });
    if (!response.ok) return UNAVAILABLE_FORECAST;
    body = await response.json();
  } catch {
    return UNAVAILABLE_FORECAST;
  } finally {
    clearTimeout(timer);
  }

  return forecastFromBody(body);
}

/**
 * Validates a batched three-point response body into a forecast. Shared by the
 * live fetch above and the climatology build (which replays archive bodies
 * through the same gate): the viewpoint must validate or the whole thing is
 * `unavailable`; a missing midpoint or ridge degrades to `partial`.
 */
export function forecastFromBody(body: unknown): SightlineForecast {
  if (!Array.isArray(body) || body.length !== SIGHTLINE_POINTS.length) {
    return UNAVAILABLE_FORECAST;
  }

  const points: Partial<Record<SightlinePointId, PointCloudSeries>> = {};
  SIGHTLINE_POINTS.forEach((point, index) => {
    const series = validatePoint(point.id, body[index]);
    if (series) points[point.id] = series;
  });

  if (!points.viewpoint) return UNAVAILABLE_FORECAST;
  const status: ForecastStatus =
    points.midpoint && points.ridge ? "ok" : "partial";
  return { status, points };
}

/**
 * Cloud layers at `instantMs`, interpolated linearly between the two hours
 * bracketing it (KTD7). Null when the instant falls outside the series.
 */
export function interpolateClouds(
  series: PointCloudSeries,
  instantMs: number,
): CloudSample | null {
  const { timesMs, low, mid, high } = series;
  const first = timesMs[0];
  const last = timesMs[timesMs.length - 1];
  if (first === undefined || last === undefined) return null;
  if (instantMs < first || instantMs > last) return null;
  let upper = timesMs.findIndex((t) => t >= instantMs);
  if (upper === -1) return null;
  if (upper === 0) upper = 1;
  const lower = upper - 1;
  const t0 = timesMs[lower]!;
  const t1 = timesMs[upper]!;
  const fraction = t1 === t0 ? 0 : (instantMs - t0) / (t1 - t0);
  const lerp = (a: number, b: number): number => a + (b - a) * fraction;
  return {
    lowPercent: lerp(low[lower]!, low[upper]!),
    midPercent: lerp(mid[lower]!, mid[upper]!),
    highPercent: lerp(high[lower]!, high[upper]!),
  };
}

/** Per-point obscuration: `min(100, low + mid + 0.5 * high)` (KTD7). */
export function obscurationPercent(sample: CloudSample): number {
  return Math.min(
    100,
    sample.lowPercent + sample.midPercent + 0.5 * sample.highPercent,
  );
}

export type OutlookTier = "clear-go" | "maybe" | "poor";

/** Clearness (100 − obscuration) to tier: ≥70 clear-go, 40–70 maybe, <40 poor. */
export function tierForClearness(clearnessPercent: number): OutlookTier {
  if (clearnessPercent >= 70) return "clear-go";
  if (clearnessPercent >= 40) return "maybe";
  return "poor";
}

/** `full` uses all three points; `partial` fell back to the viewpoint alone. */
export type OutlookCoverage = "full" | "partial";

export interface MorningOutlook {
  clearnessPercent: number;
  obscurationPercent: number;
  tier: OutlookTier;
  coverage: OutlookCoverage;
  /** The point whose obscuration set the outlook (the worst one). */
  worstPointId: SightlinePointId;
  /**
   * That point's interpolated cloud layers at the crossing instant — what the
   * scene draws the sky from (R1). Optional so a payload cached before this
   * field existed still types (KTD7).
   */
  layers?: CloudSample;
}

/**
 * The visibility outlook at one crossing instant: the worst point along the
 * sightline decides (any opaque layer blocks the view). Null when the provider
 * is unavailable or the instant is outside the forecast the points cover.
 */
export function sightlineOutlook(
  forecast: SightlineForecast,
  instantMs: number,
): MorningOutlook | null {
  if (forecast.status === "unavailable") return null;
  const pointIds: SightlinePointId[] =
    forecast.status === "ok"
      ? SIGHTLINE_POINTS.map((point) => point.id)
      : ["viewpoint"];

  let worst: {
    pointId: SightlinePointId;
    obscuration: number;
    sample: CloudSample;
  } | null = null;
  for (const pointId of pointIds) {
    const series = forecast.points[pointId];
    if (!series) return null;
    const sample = interpolateClouds(series, instantMs);
    if (!sample) return null;
    const obscuration = obscurationPercent(sample);
    if (!worst || obscuration > worst.obscuration) {
      worst = { pointId, obscuration, sample };
    }
  }
  if (!worst) return null;

  const clearness = Math.max(0, 100 - worst.obscuration);
  return {
    clearnessPercent: clearness,
    obscurationPercent: worst.obscuration,
    tier: tierForClearness(clearness),
    coverage: forecast.status === "ok" ? "full" : "partial",
    worstPointId: worst.pointId,
    layers: worst.sample,
  };
}
