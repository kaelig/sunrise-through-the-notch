/**
 * The MORNING rail (R2, date-scrub Key Decision): an `input[type=range]`
 * snapped to whole days across the almanac span, prev/next-day buttons, a
 * native `input[type=date]` for jumping straight to a date, optional
 * Today / Best-morning jumps, and the sky's pause toggle (R8, WCAG 2.2.2 —
 * every ambient motion on the page answers to it). The ten computed alignment
 * windows render as ticks on the rail, so the mornings are visible from five
 * years away.
 * Out-of-range requests clamp to the almanac bounds and are announced through
 * an aria-live status region.
 *
 * Keyboard behavior on the slider (Arrow/Home/End) is handled explicitly with
 * preventDefault so one keypress is exactly one day in every browser — and so
 * the behavior is testable outside a real browser.
 */

import { DAY_MS, dateAtNoonUtc } from "./lib/almanac.ts";

/** "January 5, 2026" for the slider's aria-valuetext and announcements. */
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

/** "Wed, Sep 23" for the rail's compact readout. */
const shortFormatter = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

let scrubberInstanceCounter = 0;

/** A window span for the rail's tick marks. */
export interface ScrubberWindowTick {
  firstDate: string;
  lastDate: string;
}

export interface ScrubberOptions {
  /** First selectable date, YYYY-MM-DD (almanac start). */
  startDate: string;
  /** Last selectable date, YYYY-MM-DD (almanac end). */
  endDate: string;
  /** Initially selected date; clamped into range. */
  initialDate: string;
  /** Called with the new YYYY-MM-DD after every user-driven change. */
  onDateChange: (date: string) => void;
  /** Alignment windows drawn as ticks on the rail. */
  windows?: readonly ScrubberWindowTick[];
  /** Renders a "Today" jump when provided (today on the LA calendar). */
  todayDate?: string;
  /** Renders a "Best morning" jump resolving from the current date. */
  resolveBestDate?: (currentDate: string) => string;
  /** An extra rail (the light rail) rendered under the morning rail. */
  extraRail?: HTMLElement;
  /**
   * Renders the sky's pause toggle at the end of the jump row (R8, WCAG
   * 2.2.2). `onToggle` receives the state the visitor just asked for.
   */
  ambient?: { onToggle: (paused: boolean) => void };
}

export interface Scrubber {
  element: HTMLElement;
  /** Currently selected date, YYYY-MM-DD. */
  getDate(): string;
  /** Selects a date programmatically (clamped, no onDateChange call). */
  setDate(date: string): void;
  /**
   * Shows or hides the pause toggle (R8). Under reduced motion the sky is
   * already still, so there is nothing left to pause and the control leaves
   * the page rather than sitting there doing nothing. Its pressed state is
   * kept while it is away, and is what the sky returns to. A no-op when no
   * `ambient` option was given.
   */
  setAmbientControlVisible(visible: boolean): void;
}

/** Human-readable form of a YYYY-MM-DD calendar date. */
export function formatCalendarDate(date: string): string {
  return dateFormatter.format(dateAtNoonUtc(date));
}

/** Compact "Wed, Sep 23 2026" form for the rail readout. */
export function formatShortDate(date: string): string {
  return `${shortFormatter.format(dateAtNoonUtc(date))} ${date.slice(0, 4)}`;
}

function dateAtIndex(startDate: string, index: number): string {
  return new Date(Date.parse(`${startDate}T00:00:00Z`) + index * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function indexOfDate(startDate: string, date: string): number {
  return Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / DAY_MS,
  );
}

export function createScrubber(options: ScrubberOptions): Scrubber {
  const { startDate, endDate, initialDate, onDateChange } = options;
  const lastIndex = indexOfDate(startDate, endDate);
  if (!Number.isInteger(lastIndex) || lastIndex < 0) {
    throw new Error(`invalid scrubber span: ${startDate}..${endDate}`);
  }

  scrubberInstanceCounter += 1;
  const sliderId = `date-scrub-${scrubberInstanceCounter}`;
  const pickerId = `date-pick-${scrubberInstanceCounter}`;

  const element = document.createElement("section");
  element.className = "scrubber";

  const status = document.createElement("p");
  status.className = "scrub-status visually-hidden";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  /* --- the morning rail --------------------------------------------- */
  const rail = document.createElement("div");
  rail.className = "rail rail--date";

  const sliderLabel = document.createElement("label");
  sliderLabel.htmlFor = sliderId;
  sliderLabel.className = "rail-label scrub-label";
  sliderLabel.textContent = "Morning";

  const track = document.createElement("div");
  track.className = "rail-track";

  const ticks = document.createElement("div");
  ticks.className = "rail-ticks";
  ticks.setAttribute("aria-hidden", "true");
  for (const w of options.windows ?? []) {
    const a = indexOfDate(startDate, w.firstDate) / lastIndex;
    const b = indexOfDate(startDate, w.lastDate) / lastIndex;
    const tick = document.createElement("i");
    tick.style.left = `${(a * 100).toFixed(3)}%`;
    tick.style.width = `${Math.max(0.35, (b - a) * 100).toFixed(3)}%`;
    ticks.append(tick);
  }

  const slider = document.createElement("input");
  slider.type = "range";
  slider.id = sliderId;
  slider.min = "0";
  slider.max = String(lastIndex);
  slider.step = "1";
  slider.className = "scrub-slider";

  track.append(ticks, slider);

  const readout = document.createElement("output");
  readout.className = "rail-read scrub-read";
  readout.setAttribute("for", sliderId);

  rail.append(sliderLabel, track, readout);

  /* --- the jump row -------------------------------------------------- */
  const prev = document.createElement("button");
  prev.type = "button";
  prev.className = "scrub-prev";
  prev.setAttribute("aria-label", "Previous day");
  prev.textContent = "− day";

  const next = document.createElement("button");
  next.type = "button";
  next.className = "scrub-next";
  next.setAttribute("aria-label", "Next day");
  next.textContent = "+ day";

  const pickerLabel = document.createElement("label");
  pickerLabel.htmlFor = pickerId;
  pickerLabel.className = "scrub-pick-label";
  pickerLabel.textContent = "Jump to";

  const picker = document.createElement("input");
  picker.type = "date";
  picker.id = pickerId;
  picker.min = startDate;
  picker.max = endDate;
  picker.className = "scrub-picker";

  let index = 0;

  const announce = (message: string): void => {
    status.textContent = message;
  };

  /** Reflects `index` into every control. */
  const render = (): void => {
    const date = dateAtIndex(startDate, index);
    const human = formatCalendarDate(date);
    slider.value = String(index);
    slider.setAttribute("aria-valuetext", human);
    picker.value = date;
    readout.textContent = formatShortDate(date);
  };

  const clampIndex = (candidate: number): number =>
    Math.min(lastIndex, Math.max(0, candidate));

  /**
   * Moves to `candidate` (clamped). Announces when the request ran past an
   * almanac bound; clears the status otherwise so stale messages don't linger.
   */
  const select = (candidate: number, notify: boolean): void => {
    const clamped = clampIndex(candidate);
    if (candidate < 0) {
      announce(
        `Already at the first date in the almanac, ${formatCalendarDate(startDate)}.`,
      );
    } else if (candidate > lastIndex) {
      announce(
        `Already at the last date in the almanac, ${formatCalendarDate(endDate)}.`,
      );
    } else {
      announce("");
    }
    const changed = clamped !== index;
    index = clamped;
    render();
    if (notify && changed) onDateChange(dateAtIndex(startDate, index));
  };

  slider.addEventListener("input", () => {
    select(Number(slider.value), true);
  });

  slider.addEventListener("keydown", (event) => {
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
    };
    const step = steps[event.key];
    if (step !== undefined) {
      event.preventDefault();
      select(index + step, true);
    } else if (event.key === "Home") {
      event.preventDefault();
      select(0, true);
    } else if (event.key === "End") {
      event.preventDefault();
      select(lastIndex, true);
    }
  });

  prev.addEventListener("click", () => select(index - 1, true));
  next.addEventListener("click", () => select(index + 1, true));

  picker.addEventListener("change", () => {
    const value = picker.value;
    const requested = /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? indexOfDate(startDate, value)
      : null;
    if (requested === null) {
      render(); // restore a cleared/invalid picker to the current date
      return;
    }
    if (requested < 0 || requested > lastIndex) {
      const clamped = clampIndex(requested);
      const bound = dateAtIndex(startDate, clamped);
      announce(
        `${formatCalendarDate(value)} is outside the almanac; showing ${formatCalendarDate(bound)}.`,
      );
      const changed = clamped !== index;
      index = clamped;
      render();
      if (changed) onDateChange(bound);
      return;
    }
    select(requested, true);
  });

  // Label and field stay one unit so narrow viewports never orphan the label.
  const pick = document.createElement("span");
  pick.className = "scrub-pick";
  pick.append(pickerLabel, picker);

  const jump = document.createElement("div");
  jump.className = "scrub-jump";
  jump.append(prev, next, pick);

  if (options.todayDate !== undefined) {
    const todayIndex = clampIndex(indexOfDate(startDate, options.todayDate));
    const today = document.createElement("button");
    today.type = "button";
    today.className = "scrub-today";
    today.textContent = "Today";
    today.addEventListener("click", () => select(todayIndex, true));
    jump.append(today);
  }

  const resolveBestDate = options.resolveBestDate;
  if (resolveBestDate) {
    const best = document.createElement("button");
    best.type = "button";
    best.className = "scrub-best";
    best.textContent = "Best morning";
    best.addEventListener("click", () =>
      select(clampIndex(indexOfDate(startDate, resolveBestDate(dateAtIndex(startDate, index)))), true),
    );
    jump.append(best);
  }

  /* --- the sky's pause toggle (R8, WCAG 2.2.2) ----------------------- */
  // Last in the row, and in the row's one shared button style: stopping the
  // sky is a jump-row action like any other, not a special control.
  const ambient = options.ambient;
  let pause: HTMLButtonElement | null = null;
  if (ambient) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "scrub-pause";
    // The name says what the control IS, so it never changes underfoot — the
    // pressed state is aria-pressed's job, and the amber wash's.
    toggle.textContent = "Pause the sky";
    toggle.setAttribute("aria-pressed", "false");
    toggle.addEventListener("click", () => {
      const paused = toggle.getAttribute("aria-pressed") !== "true";
      toggle.setAttribute("aria-pressed", String(paused));
      ambient.onToggle(paused);
    });
    jump.append(toggle);
    pause = toggle;
  }

  const rails = document.createElement("div");
  rails.className = "rails";
  rails.append(rail);
  if (options.extraRail) rails.append(options.extraRail);

  element.append(rails, jump, status);

  index = clampIndex(indexOfDate(startDate, initialDate));
  render();

  return {
    element,
    getDate: () => dateAtIndex(startDate, index),
    setDate: (date: string) => {
      index = clampIndex(indexOfDate(startDate, date));
      render();
    },
    setAmbientControlVisible: (visible: boolean) => {
      if (pause) pause.hidden = !visible;
    },
  };
}
