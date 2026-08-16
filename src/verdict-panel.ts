/**
 * The homepage verdict panel (U7: R5, R6, R7), First Light edition.
 *
 * Fetches GET /api/verdict and renders the payload as the first copy under the
 * scene: the plain-language verdict headline leads, then the window's mornings
 * as a pickable grid (published times, alignment meters, outlook tiers), the
 * calendar-feed pointer, and the unobstructed-view caveat.
 *
 * The panel also owns the scene-reactive copy when `sceneTargets` is provided:
 * the sky headline (the scrubbed morning's astronomy sentence), the alignment
 * score and meter, the date/window line, and the per-morning sky-outlook line.
 * All of it derives from the bundled almanac plus the fetched payload; the
 * published crossing times come from the almanac verbatim (KTD5).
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
  almanacDay,
  upcomingWindow,
  windowContaining,
  zonedDateString,
  type Almanac,
  type AlmanacWindow,
} from "./lib/almanac.ts";
import {
  CLIMATOLOGY_PLACEHOLDER_PREFIX,
  climatologyShortLine,
  seasonForDate,
  type ClimatologyConfig,
  type ClimatologyEntry,
} from "./lib/climatology.ts";
import type { OutlookTier } from "./lib/weather.ts";
import {
  CALENDAR_FEED_PATH,
  UNOBSTRUCTED_VIEW_CAVEAT,
  laDateLabel as dateLabel,
  type VerdictMorning,
  type VerdictPayload,
  type VerdictWindow,
} from "./lib/verdict.ts";
import { formatCalendarDate, formatShortDate } from "./scrubber.ts";

/** The verdict endpoint the panel fetches. */
export const VERDICT_ENDPOINT = "/api/verdict";

// The climatology contract lives in src/lib/climatology.ts (shared with the
// build script); re-exported here so panel callers keep one import site.
export {
  CLIMATOLOGY_PLACEHOLDER_PREFIX,
  seasonForDate,
  type ClimatologyConfig,
  type ClimatologyEntry,
  type Season,
} from "./lib/climatology.ts";

/** The scene-side copy slots the panel writes when mounted on the homepage. */
export interface SceneTargets {
  /** The sky headline (the scrubbed morning's astronomy sentence). */
  headline: HTMLElement;
  /** The dateline under the sky headline: the morning the sentence is about. */
  dateline: HTMLElement;
  /** The big alignment score number. */
  scoreNum: HTMLElement;
  /** The score meter element carrying the --score custom property. */
  meter: HTMLElement;
  /** The date-and-window line. */
  when: HTMLElement;
  /** The per-morning sky-outlook / climatology line. */
  outlook: HTMLElement;
}

export interface VerdictPanelOptions {
  /** The bundled almanac — powers the astronomy-only fallback (AE4). */
  almanac: Almanac;
  /** Canonical host from config/site.json for the advertised feed URL (KTD10). */
  siteHost: string;
  climatology: ClimatologyConfig;
  /** Scene copy slots; when absent the panel renders headline-first (tests). */
  sceneTargets?: SceneTargets;
  /** Called when the visitor picks a morning from the grid. */
  onPickDate?: (date: string) => void;
  /** Injectable for tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  /** Injectable clock for the fallback render; defaults to the real one. */
  now?: () => Date;
}

export interface VerdictPanel {
  element: HTMLElement;
  /** Resolves once the panel has rendered its final state. */
  ready: Promise<void>;
  /** Re-renders the scene-reactive copy for the scrubbed date. */
  setDate(date: string): void;
  /** The colophon's honest-scale line; the scene writes it. */
  setScaleNote(text: string): void;
  /** The verdict's recommended morning (bestDate), once fetched; else null. */
  getRecommendedDate(): string | null;
  /**
   * The fetched morning for a date — the named mornings first, then the
   * horizon days (U6: R1, R4). Null before the payload lands, in the
   * astronomy-only state, or when the date is not covered; a stale payload
   * without `horizonDays` simply narrows the search (KTD7).
   */
  getMorning(date: string): VerdictMorning | null;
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
    Array.isArray(candidate["mornings"]) &&
    // Optional, but if it is there it has to be a list: the panel iterates it,
    // and a string would iterate as characters rather than fail.
    (candidate["horizonDays"] === undefined ||
      Array.isArray(candidate["horizonDays"]))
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

/**
 * The decorative field of past mornings (R5): one dot per historical window
 * morning, one row per year, in the meter's amber ramp — clear mornings glow,
 * clouded ones sit back. Purely decorative: aria-hidden, with the copy
 * sentence carrying every figure the dots suggest.
 */
function climatologyField(entry: ClimatologyEntry): HTMLElement | null {
  const matrix = entry.matrix;
  if (!matrix || matrix.tiers.length === 0) return null;
  const field = el("span", "clim-field");
  field.setAttribute("aria-hidden", "true");
  for (const row of matrix.tiers) {
    const year = el("span", "clim-year");
    for (const code of row) {
      const dot = el("i", "clim-dot");
      if (code === "c" || code === "m" || code === "p") {
        dot.classList.add(`clim-dot--${code}`);
      }
      year.append(dot);
    }
    field.append(year);
  }
  return field;
}

function climatologyElement(
  date: string,
  climatology: ClimatologyConfig,
  compact = false,
): HTMLElement {
  const container = el("p", "verdict-climatology");
  container.append(el("span", "verdict-climatology-label", "Climatology: "));
  const entry = climatology[seasonForDate(date)];
  const copy = entry?.copy;
  if (typeof copy !== "string" || copy.startsWith(CLIMATOLOGY_PLACEHOLDER_PREFIX)) {
    // Placeholder config: show a visible marker, never a fabricated figure.
    // Compact (grid-cell) form is the bare marker; the full sentence with the
    // owner instruction renders once, in the particulars line above the grid.
    container.append(el("mark", "verdict-placeholder", "Placeholder"));
    if (!compact) {
      container.append(
        document.createTextNode(
          " — the clear-morning share for this window is not yet computed" +
            " (run `npm run climatology`).",
        ),
      );
    }
  } else if (compact) {
    // Grid cells get the one-line form when the figures exist to derive it.
    container.append(
      document.createTextNode(entry.stats ? climatologyShortLine(entry.stats) : copy),
    );
  } else {
    container.append(document.createTextNode(copy));
    const field = climatologyField(entry);
    if (field) {
      // Progressive disclosure: the field is a treat, not the point, and open
      // by default it shoved the morning and light rails below the fold. A
      // native <details>, closed until asked, keeps the instrument compact.
      const disclosure = document.createElement("details");
      disclosure.className = "clim-disclosure";
      const summary = document.createElement("summary");
      summary.className = "clim-summary";
      const total = entry.stats
        ? entry.stats.countedMornings + entry.stats.missingMornings
        : null;
      summary.textContent =
        total === null
          ? "Show the past mornings"
          : `Show the ${String(total)} past mornings`;
      const legend = el("span", "visually-hidden");
      legend.textContent =
        "Decorative dot field, one dot per past window morning; the figures" +
        " are in the sentence above.";
      disclosure.append(summary, legend, field);
      const block = el("div", "clim-block");
      block.append(container, disclosure);
      return block;
    }
  }
  return container;
}

/** The almanac-shaped slice a grid cell needs, from either data source. */
interface GridMorning {
  date: string;
  score: number;
  timePhrase: string;
  flag: "Best" | "Backup" | null;
  /** The visibility line under the meter, or null for none. */
  visibility: HTMLElement | null;
  ariaLabel: string;
}

function gridMorningFromPayload(
  morning: VerdictMorning,
  payload: VerdictPayload,
  climatology: ClimatologyConfig,
): GridMorning {
  const flag =
    morning.date === payload.bestDate
      ? "Best"
      : morning.date === payload.backupDate
        ? "Backup"
        : null;
  // Grid cells carry visibility in compact form; the full sentences live in
  // the particulars line above (fix: no repeated 20-word paragraphs per cell).
  let visibility: HTMLElement | null;
  if (morning.outlook) {
    visibility = el(
      "span",
      "verdict-outlook",
      `${String(Math.round(morning.outlook.clearnessPercent))}% · ` +
        tierText(morning.outlook.tier) +
        (morning.outlook.coverage === "partial" ? " · viewpoint only" : ""),
    );
  } else if (morning.beyondForecast) {
    visibility = climatologyElement(morning.date, climatology, true);
  } else {
    // Seam morning inside the horizon but past the provider's series end, or
    // a degraded fetch: never leave a listed morning with no visibility copy.
    visibility = el("span", "verdict-outlook", "outlook not available yet");
  }
  return {
    date: morning.date,
    score: morning.score,
    timePhrase: crossingPhrase(morning),
    flag,
    visibility,
    ariaLabel:
      `${formatCalendarDate(morning.date)}, ${crossingPhrase(morning)}, ` +
      `alignment ${String(Math.round(morning.score))}%` +
      (flag === "Best" ? ", best morning" : flag === "Backup" ? ", backup morning" : ""),
  };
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
  const link = el("a", "verdict-feed-link", `${siteHost}${path}`);
  link.setAttribute("href", url);
  container.append(
    document.createTextNode(
      "Every window morning lands on your calendar: copy ",
    ),
    link,
    document.createTextNode(
      " into your calendar app's “subscribe by URL” option.",
    ),
  );
  return container;
}

/* ------------------------------------------------------------------ */
/* Entry                                                               */
/* ------------------------------------------------------------------ */

export function createVerdictPanel(options: VerdictPanelOptions): VerdictPanel {
  const { almanac } = options;
  const element = el("section", "verdict-panel");
  element.setAttribute("aria-label", "Verdict and coming mornings");
  element.append(el("p", "verdict-headline", "Checking the next alignment…"));

  /** Persistent so the scene can keep writing it across re-renders. */
  const scaleNote = el("p", "scale-note");

  let payload: VerdictPayload | null = null;
  let astronomyOnly = false;
  let currentDate: string | null = null;
  let gridList: HTMLOListElement | null = null;

  /* ------------------------------------------------------------------ */
  /* The mornings grid                                                   */
  /* ------------------------------------------------------------------ */

  function gridCell(morning: GridMorning): HTMLLIElement {
    const item = el("li", "verdict-morning");
    const interactive = options.onPickDate !== undefined;
    const cell = document.createElement(interactive ? "button" : "div");
    cell.className = "m-btn";
    if (interactive) {
      (cell as HTMLButtonElement).type = "button";
      cell.addEventListener("click", () => options.onPickDate?.(morning.date));
    }
    cell.setAttribute("data-date", morning.date);
    cell.setAttribute("aria-label", morning.ariaLabel);
    if (morning.date === currentDate) cell.setAttribute("aria-current", "true");

    const flag = el(
      "span",
      morning.flag ? "m-flag verdict-morning-flag" : "m-flag",
      morning.flag ?? "",
    );
    const date = el("span", "m-date", formatShortDate(morning.date).slice(0, -5));
    const time = el("span", "m-time", morning.timePhrase);
    const foot = el("span", "m-foot");
    foot.append(
      el("span", "m-foot-word", "alignment"),
      el("b", "m-foot-num", `${String(Math.round(morning.score))}%`),
    );
    const meter = el("span", "m-meter");
    meter.style.setProperty("--score", morning.score.toFixed(1));
    meter.append(document.createElement("i"));

    cell.append(flag, date, time, foot, meter);
    if (morning.visibility) cell.append(morning.visibility);
    item.append(cell);
    return item;
  }

  /** "September 12" — window bounds in the grid note. */
  const monthDay = new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const monthDayOf = (date: string): string =>
    monthDay.format(new Date(`${date}T12:00:00Z`));

  function morningsSection(
    mornings: GridMorning[],
    window: VerdictWindow | AlmanacWindow | null,
  ): HTMLElement {
    const section = el("section", "mornings");
    const heading = el("h3", "mornings-heading", "The window's mornings ");
    if (window) {
      // Say what the list IS: these cells are a selection, not the window.
      const which =
        mornings.length < window.dayCount
          ? `the ${String(mornings.length)} strongest of ${String(window.dayCount)}`
          : `all ${String(window.dayCount)}`;
      heading.append(
        el(
          "em",
          "mornings-note",
          `${which}, ${monthDayOf(window.firstDate)} to ${monthDayOf(window.lastDate)} — ` +
            `pick one and the sky above becomes that morning`,
        ),
      );
    }
    gridList = el("ol", "verdict-mornings");
    for (const morning of mornings) gridList.append(gridCell(morning));
    section.append(heading, gridList);
    return section;
  }

  function colophon(feedPath: unknown): HTMLElement {
    const foot = el("footer", "colophon");
    foot.append(
      feedElement(options.siteHost, feedPath),
      el("p", "verdict-caveat", UNOBSTRUCTED_VIEW_CAVEAT),
      scaleNote,
    );
    return foot;
  }

  /* ------------------------------------------------------------------ */
  /* States                                                              */
  /* ------------------------------------------------------------------ */

  function renderVerdict(body: VerdictPayload): void {
    const timeZone = body.timeZone || almanac.timeZone;
    const parts: HTMLElement[] = [];

    // R6: the headline is the first copy in the panel.
    parts.push(el("p", "verdict-headline", body.headline));

    if (body.weatherStatus === "unavailable") {
      parts.push(
        el(
          "p",
          "verdict-visibility verdict-visibility--unavailable",
          "Visibility outlook unavailable right now — the times and alignment" +
            " above still hold.",
        ),
      );
    } else if (body.weatherStatus === "partial") {
      parts.push(
        el(
          "p",
          "verdict-visibility verdict-visibility--partial",
          "The visibility outlook covers only part of the sightline right now.",
        ),
      );
    }

    if (body.state !== "in-window" && body.window) {
      parts.push(windowDetailLine(body.window, timeZone));
    }

    const grid = body.mornings.map((morning) =>
      gridMorningFromPayload(morning, body, options.climatology),
    );
    if (grid.length > 0) {
      parts.push(morningsSection(grid, body.window ?? null));
    }

    parts.push(colophon(body.calendarFeedPath));
    element.replaceChildren(...parts);
  }

  /**
   * AE4: the verdict function failed, but the almanac is bundled client-side —
   * render the upcoming window and mark visibility unavailable.
   */
  function renderAstronomyOnly(): void {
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
    parts.push(colophon(null));

    element.classList.add("verdict-panel--astronomy-only");
    element.replaceChildren(...parts);
  }

  /* ------------------------------------------------------------------ */
  /* Scene-reactive copy (the scrubbed morning's particulars)            */
  /* ------------------------------------------------------------------ */

  function inNotch(azimuthDeg: number): boolean {
    return (
      azimuthDeg >= almanac.notch.azimuthLeft &&
      azimuthDeg <= almanac.notch.azimuthRight
    );
  }

  /** "7:02 AM" — the display headline drops the zone; detail lines keep it. */
  const headlineTime = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: almanac.timeZone,
  });

  /** "Wednesday, September 23, 2026" for the date-and-window line. */
  const weekdayDate = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

  /** The sky headline: the scrubbed morning's astronomy, plain language. */
  function sceneHeadline(date: string): string {
    const day = almanacDay(almanac, date);
    if (!day || day.crossingUtc === null || day.crossingAzimuthDeg === null) {
      return "No ridge crossing is published for this morning.";
    }
    const time = headlineTime.format(new Date(day.crossingUtc));
    const inside = inNotch(day.crossingAzimuthDeg);
    if (inside && day.score >= 80) return `The sun comes up inside the notch at ${time}.`;
    if (inside && day.score >= 50) return `The sun comes up just inside the notch at ${time}.`;
    if (inside && day.score > 0)
      return `The sun clears the ridge at ${time}, on the notch's shoulder.`;
    const off = day.crossingAzimuthDeg - almanac.notch.azimuthCenter;
    const dir = off < 0 ? "north" : "south";
    return `The sun clears the ridge at ${time}, ${Math.abs(off).toFixed(0)}° ${dir} of the notch.`;
  }

  function whenLine(date: string): string {
    const window = windowContaining(almanac, date);
    let when = weekdayDate.format(new Date(`${date}T12:00:00Z`));
    if (window) {
      const dayNumber =
        Math.round(
          (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${window.firstDate}T00:00:00Z`)) /
            86_400_000,
        ) + 1;
      when +=
        date === window.peakDate
          ? ` — the peak of a window running ${dateLabel(window.firstDate, almanac.timeZone)} to ${dateLabel(window.lastDate, almanac.timeZone)}.`
          : ` — day ${String(dayNumber)} of ${String(window.dayCount)} in this window.`;
    } else {
      const next = upcomingWindow(almanac, date);
      when += next
        ? ` — outside a window. The next opens ${dateLabel(next.firstDate, almanac.timeZone)}.`
        : " — outside a window, with none following in the almanac's span.";
    }
    return when;
  }

  /** The sky-outlook line for the scrubbed date, honest about its source. */
  function outlookLine(date: string): HTMLElement {
    const morning = payload?.mornings.find((m) => m.date === date);
    if (morning?.outlook) {
      return el(
        "p",
        "verdict-outlook",
        `Sky outlook: ${tierText(morning.outlook.tier)}, about ` +
          `${String(Math.round(morning.outlook.clearnessPercent))}% clear` +
          (morning.outlook.coverage === "partial" ? " (viewpoint only)." : "."),
      );
    }
    if (morning && !morning.beyondForecast && !astronomyOnly) {
      return el(
        "p",
        "verdict-outlook",
        "Visibility outlook not available for this morning yet.",
      );
    }
    const window = windowContaining(almanac, date);
    if (window) return climatologyElement(date, options.climatology);
    return el(
      "p",
      "verdict-outlook",
      astronomyOnly
        ? "Visibility outlook unavailable right now."
        : "Outside an alignment window — no sky outlook is published for this morning.",
    );
  }

  function setDate(date: string): void {
    currentDate = date;
    const targets = options.sceneTargets;
    if (targets) {
      const day = almanacDay(almanac, date);
      targets.headline.textContent = sceneHeadline(date);
      // The headline names a time; the dateline says which morning it is.
      targets.dateline.textContent = weekdayDate.format(new Date(`${date}T12:00:00Z`));
      targets.scoreNum.textContent =
        day === undefined ? "—" : String(Math.round(day.score));
      targets.meter.style.setProperty("--score", (day?.score ?? 0).toFixed(1));
      targets.when.textContent = whenLine(date);
      targets.outlook.replaceChildren(outlookLine(date));
    }
    if (gridList) {
      for (const cell of gridList.querySelectorAll(".m-btn")) {
        if (cell.getAttribute("data-date") === date) {
          cell.setAttribute("aria-current", "true");
        } else {
          cell.removeAttribute("aria-current");
        }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Fetch                                                               */
  /* ------------------------------------------------------------------ */

  const fetchImpl =
    options.fetchImpl ??
    ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));

  const ready = (async () => {
    try {
      const response = await fetchImpl(VERDICT_ENDPOINT);
      if (!response.ok) throw new Error(`verdict responded ${String(response.status)}`);
      const body: unknown = await response.json();
      if (!isVerdictPayload(body)) throw new Error("malformed verdict payload");
      payload = body;
      renderVerdict(body);
    } catch {
      astronomyOnly = true;
      renderAstronomyOnly();
    }
    if (currentDate !== null) setDate(currentDate);
  })();

  return {
    element,
    ready,
    setDate,
    setScaleNote(text: string): void {
      scaleNote.textContent = text;
    },
    getRecommendedDate: () =>
      typeof payload?.bestDate === "string" && payload.bestDate !== ""
        ? payload.bestDate
        : null,
    getMorning: (date) =>
      payload?.mornings.find((m) => m.date === date) ??
      payload?.horizonDays?.find((m) => m.date === date) ??
      null,
  };
}
