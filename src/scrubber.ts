/**
 * The date scrub control (R2, date-scrub Key Decision): an `input[type=range]`
 * snapped to whole days across the almanac span, prev/next-day buttons, and a
 * native `input[type=date]` for jumping straight to a date. Out-of-range
 * requests clamp to the almanac bounds and are announced through an aria-live
 * status region.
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

let scrubberInstanceCounter = 0;

export interface ScrubberOptions {
  /** First selectable date, YYYY-MM-DD (almanac start). */
  startDate: string;
  /** Last selectable date, YYYY-MM-DD (almanac end). */
  endDate: string;
  /** Initially selected date; clamped into range. */
  initialDate: string;
  /** Called with the new YYYY-MM-DD after every user-driven change. */
  onDateChange: (date: string) => void;
}

export interface Scrubber {
  element: HTMLElement;
  /** Currently selected date, YYYY-MM-DD. */
  getDate(): string;
  /** Selects a date programmatically (clamped, no onDateChange call). */
  setDate(date: string): void;
}

/** Human-readable form of a YYYY-MM-DD calendar date. */
export function formatCalendarDate(date: string): string {
  return dateFormatter.format(dateAtNoonUtc(date));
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
  status.className = "scrub-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  const currentDate = document.createElement("p");
  currentDate.className = "scrub-date";

  const sliderLabel = document.createElement("label");
  sliderLabel.htmlFor = sliderId;
  sliderLabel.className = "scrub-label";
  sliderLabel.textContent = "Sunrise date";

  const slider = document.createElement("input");
  slider.type = "range";
  slider.id = sliderId;
  slider.min = "0";
  slider.max = String(lastIndex);
  slider.step = "1";
  slider.className = "scrub-slider";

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
  pickerLabel.textContent = "Jump to date";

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
    currentDate.textContent = human;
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

  const controls = document.createElement("div");
  controls.className = "scrub-controls";
  controls.append(prev, slider, next);

  const jump = document.createElement("div");
  jump.className = "scrub-jump";
  jump.append(pickerLabel, picker);

  element.append(currentDate, sliderLabel, controls, jump, status);

  index = clampIndex(indexOfDate(startDate, initialDate));
  render();

  return {
    element,
    getDate: () => dateAtIndex(startDate, index),
    setDate: (date: string) => {
      index = clampIndex(indexOfDate(startDate, date));
      render();
    },
  };
}
