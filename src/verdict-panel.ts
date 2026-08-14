/**
 * The homepage verdict panel (U7: R5, R6, R7).
 *
 * Fetches GET /api/verdict and renders the payload as the first copy under the
 * silhouette: the plain-language headline leads, then the coming mornings with
 * their published times and outlook tiers, the next-window details with the
 * calendar-feed pointer, and the unobstructed-view caveat.
 *
 * If the fetch fails in any way — network error, non-200, malformed body —
 * the panel renders the astronomy-only state from the client-side almanac
 * (AE4): the upcoming window still shows, visibility is marked unavailable,
 * and the page is never blank because the function failed.
 *
 * Beyond-forecast window mornings get per-season copy from
 * `config/climatology.json`, always labeled climatology, never forecast (R5).
 * A copy string starting with "PLACEHOLDER" renders as a visible placeholder
 * marker — never a fabricated figure.
 *
 * Every dynamic string lands via `textContent` or attribute setters; a hostile
 * string in any payload field renders as inert text.
 */

import {
  upcomingWindow,
  zonedDateString,
  type Almanac,
  type AlmanacWindow,
} from "./lib/almanac.ts";
import type { OutlookTier } from "./lib/weather.ts";
import {
  CALENDAR_FEED_PATH,
  UNOBSTRUCTED_VIEW_CAVEAT,
  type VerdictMorning,
  type VerdictPayload,
  type VerdictWindow,
} from "./lib/verdict.ts";

/** The verdict endpoint the panel fetches. */
export const VERDICT_ENDPOINT = "/api/verdict";

/** Climatology copy starting with this prefix renders as a placeholder (R5). */
export const CLIMATOLOGY_PLACEHOLDER_PREFIX = "PLACEHOLDER";

/** The two window kinds the almanac produces: March and September runs. */
export type Season = "spring" | "fall";

export interface ClimatologyEntry {
  copy: string;
}

/** Shape of `config/climatology.json` (KTD13). */
export interface ClimatologyConfig {
  _note?: string;
  spring: ClimatologyEntry;
  fall: ClimatologyEntry;
}

/** First-half dates belong to the spring window kind, second-half to fall. */
export function seasonForDate(date: string): Season {
  const month = Number(date.slice(5, 7));
  return month >= 1 && month <= 6 ? "spring" : "fall";
}

export interface VerdictPanelOptions {
  /** The bundled almanac — powers the astronomy-only fallback (AE4). */
  almanac: Almanac;
  /** Canonical host from config/site.json for the advertised feed URL (KTD10). */
  siteHost: string;
  climatology: ClimatologyConfig;
  /** Injectable for tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  /** Injectable clock for the fallback render; defaults to the real one. */
  now?: () => Date;
}

export interface VerdictPanel {
  element: HTMLElement;
  /** Resolves once the panel has rendered its final state. */
  ready: Promise<void>;
}

/* ------------------------------------------------------------------ */
/* DOM helpers — textContent only, never innerHTML                     */
/* ------------------------------------------------------------------ */

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** "Monday, September 14" — falls back to the raw string if unparseable. */
function dateLabel(date: string, timeZone: string): string {
  const ms = Date.parse(`${date}T12:00:00Z`);
  if (!Number.isFinite(ms)) return date;
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(new Date(ms));
  } catch {
    return date;
  }
}

/* ------------------------------------------------------------------ */
/* Payload validation                                                  */
/* ------------------------------------------------------------------ */

function isVerdictPayload(value: unknown): value is VerdictPayload {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    (candidate["state"] === "in-window" ||
      candidate["state"] === "next-window" ||
      candidate["state"] === "no-window") &&
    typeof candidate["headline"] === "string" &&
    typeof candidate["caveat"] === "string" &&
    Array.isArray(candidate["mornings"])
  );
}

/* ------------------------------------------------------------------ */
/* Copy                                                                */
/* ------------------------------------------------------------------ */

function tierText(tier: OutlookTier): string {
  switch (tier) {
    case "clear-go":
      return "clear — go look";
    case "maybe":
      return "could go either way";
    case "poor":
      return "likely clouded";
    default:
      return "outlook unknown";
  }
}

/** KTD9 wording: score-0 mornings only "clear the ridge". */
function crossingPhrase(morning: VerdictMorning): string {
  const time =
    typeof morning.crossingLocalTime === "string" && morning.crossingLocalTime !== ""
      ? morning.crossingLocalTime
      : null;
  if (morning.crossingUtc === null && time === null) {
    return "no ridge crossing published";
  }
  const at = time === null ? "around sunrise" : `at ${time}`;
  return morning.timeLabel === "in-the-notch"
    ? `sun in the notch ${at}`
    : `sun clears the ridge ${at}`;
}

/* ------------------------------------------------------------------ */
/* Fragments                                                           */
/* ------------------------------------------------------------------ */

function climatologyElement(
  date: string,
  climatology: ClimatologyConfig,
): HTMLElement {
  const container = el("p", "verdict-climatology");
  container.append(el("span", "verdict-climatology-label", "Climatology: "));
  const copy = climatology[seasonForDate(date)]?.copy;
  if (typeof copy !== "string" || copy.startsWith(CLIMATOLOGY_PLACEHOLDER_PREFIX)) {
    // Placeholder config: show a visible marker, never a fabricated figure.
    container.append(
      el("mark", "verdict-placeholder", "Placeholder"),
      document.createTextNode(
        " — the clear-morning share for this window is not yet computed" +
          " (owner fills config/climatology.json).",
      ),
    );
  } else {
    container.append(document.createTextNode(copy));
  }
  return container;
}

function morningItem(
  morning: VerdictMorning,
  payload: VerdictPayload,
  climatology: ClimatologyConfig,
  timeZone: string,
): HTMLElement {
  const item = el("li", "verdict-morning");
  if (morning.date === payload.bestDate) {
    item.append(el("span", "verdict-morning-flag", "Best"));
  } else if (morning.date === payload.backupDate) {
    item.append(el("span", "verdict-morning-flag", "Backup"));
  }
  item.append(
    el(
      "span",
      "verdict-morning-line",
      `${dateLabel(morning.date, timeZone)} — ${crossingPhrase(morning)}` +
        ` (alignment ${String(morning.score)}/100).`,
    ),
  );
  if (morning.outlook) {
    item.append(
      el(
        "span",
        "verdict-outlook",
        `Forecast: ${tierText(morning.outlook.tier)}, about ` +
          `${String(Math.round(morning.outlook.clearnessPercent))}% clear` +
          (morning.outlook.coverage === "partial" ? " (viewpoint only)." : "."),
      ),
    );
  } else if (morning.beyondForecast) {
    item.append(climatologyElement(morning.date, climatology));
  }
  return item;
}

function windowDetailLine(
  window: VerdictWindow | AlmanacWindow,
  timeZone: string,
): HTMLElement {
  return el(
    "p",
    "verdict-window",
    `The window runs ${String(window.dayCount)} mornings; alignment peaks on ` +
      `${dateLabel(window.peakDate, timeZone)}.`,
  );
}

function feedElement(siteHost: string, feedPath: unknown): HTMLElement {
  // Only a same-site absolute path is trusted; anything else falls back to
  // the constant, so a hostile payload can never point the link elsewhere.
  const path =
    typeof feedPath === "string" && feedPath.startsWith("/")
      ? feedPath
      : CALENDAR_FEED_PATH;
  const url = `https://${siteHost}${path}`;
  const container = el("p", "verdict-feed");
  container.append(el("span", "verdict-feed-label", "Calendar feed: "));
  const link = el("a", "verdict-feed-link", url);
  link.setAttribute("href", url);
  container.append(
    link,
    document.createTextNode(
      " — copy this address into your calendar app's “subscribe by URL”" +
        " option and every window morning lands on your calendar.",
    ),
  );
  return container;
}

/* ------------------------------------------------------------------ */
/* States                                                              */
/* ------------------------------------------------------------------ */

function renderVerdict(
  root: HTMLElement,
  payload: VerdictPayload,
  options: VerdictPanelOptions,
): void {
  const timeZone = payload.timeZone || options.almanac.timeZone;
  const parts: HTMLElement[] = [];

  // R6: the headline is the first copy in the slot.
  parts.push(el("p", "verdict-headline", payload.headline));

  if (payload.weatherStatus === "unavailable") {
    parts.push(
      el(
        "p",
        "verdict-visibility verdict-visibility--unavailable",
        "Visibility outlook unavailable right now — the times and alignment" +
          " above still hold.",
      ),
    );
  } else if (payload.weatherStatus === "partial") {
    parts.push(
      el(
        "p",
        "verdict-visibility verdict-visibility--partial",
        "The visibility outlook covers only part of the sightline right now.",
      ),
    );
  }

  if (payload.state !== "in-window" && payload.window) {
    parts.push(windowDetailLine(payload.window, timeZone));
  }

  if (payload.mornings.length > 0) {
    const list = el("ul", "verdict-mornings");
    for (const morning of payload.mornings) {
      list.append(morningItem(morning, payload, options.climatology, timeZone));
    }
    parts.push(list);
  }

  if (payload.state !== "in-window") {
    parts.push(feedElement(options.siteHost, payload.calendarFeedPath));
  }

  parts.push(el("p", "verdict-caveat", UNOBSTRUCTED_VIEW_CAVEAT));
  root.replaceChildren(...parts);
}

/**
 * AE4: the verdict function failed, but the almanac is bundled client-side —
 * render the upcoming window and mark visibility unavailable.
 */
function renderAstronomyOnly(root: HTMLElement, options: VerdictPanelOptions): void {
  const { almanac } = options;
  const now = options.now?.() ?? new Date();
  const today = zonedDateString(now, almanac.timeZone);
  const window = upcomingWindow(almanac, today);

  const headline = window
    ? window.firstDate <= today
      ? `An alignment window is under way and runs through ` +
        `${dateLabel(window.lastDate, almanac.timeZone)}.`
      : `The next alignment window opens ${dateLabel(window.firstDate, almanac.timeZone)} ` +
        `and runs through ${dateLabel(window.lastDate, almanac.timeZone)}.`
    : "No upcoming alignment window falls within the almanac's span.";

  const parts: HTMLElement[] = [el("p", "verdict-headline", headline)];
  parts.push(
    el(
      "p",
      "verdict-visibility verdict-visibility--unavailable",
      "Visibility outlook unavailable right now — sunrise times and alignment" +
        " still hold; check the sky yourself before heading out.",
    ),
  );
  if (window) parts.push(windowDetailLine(window, almanac.timeZone));
  parts.push(feedElement(options.siteHost, null));
  parts.push(el("p", "verdict-caveat", UNOBSTRUCTED_VIEW_CAVEAT));

  root.classList.add("verdict-panel--astronomy-only");
  root.replaceChildren(...parts);
}

/* ------------------------------------------------------------------ */
/* Entry                                                               */
/* ------------------------------------------------------------------ */

export function createVerdictPanel(options: VerdictPanelOptions): VerdictPanel {
  const element = el("div", "verdict-panel");
  element.append(el("p", "verdict-headline", "Checking the next alignment…"));

  const fetchImpl =
    options.fetchImpl ??
    ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));

  const ready = (async () => {
    try {
      const response = await fetchImpl(VERDICT_ENDPOINT);
      if (!response.ok) throw new Error(`verdict responded ${String(response.status)}`);
      const body: unknown = await response.json();
      if (!isVerdictPayload(body)) throw new Error("malformed verdict payload");
      renderVerdict(element, body, options);
    } catch {
      renderAstronomyOnly(element, options);
    }
  })();

  return { element, ready };
}
