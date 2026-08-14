/**
 * The subscribable calendar feed (R9, R14, R15).
 *
 * Pure: the almanac, the request instant, and the canonical host all arrive
 * as explicit inputs, so tests can freeze time and the function shell stays a
 * two-line adapter. The host comes from config/site.json at the call site —
 * never from request headers, which are attacker-controlled (KTD10).
 *
 * Events are the window mornings whose Los Angeles calendar date falls in the
 * current or next calendar year at request time. The five-year almanac is
 * filtered here on every request, so the feed never looks empty at year end.
 * DTSTART is the ridge-crossing instant as a UTC instant, which sidesteps
 * VTIMEZONE fragility across the DST-adjacent March window (KTD8); the
 * human-readable LA wall-clock time rides in the summary instead.
 */

import ical, { ICalCalendarMethod } from "ical-generator";

import {
  LOS_ANGELES_TIME_ZONE,
  zonedDateString,
  type Almanac,
  type AlmanacDay,
} from "./almanac.ts";

/** Calendar display name (R9). */
export const CALENDAR_NAME = "Sunrise Through the Notch";

/** How long each morning's event lasts. */
export const EVENT_DURATION_MINUTES = 20;

export interface CalendarFeedOptions {
  almanac: Almanac;
  /** The request instant — the only clock the feed knows about. */
  now: Date;
  /** Canonical site host for UIDs and advertised URLs (config/site.json). */
  host: string;
}

/**
 * Stable per-morning UID: `alignment-YYYY-MM-DD@<host>`. Identical across
 * regenerations, so subscribed apps diff cleanly instead of duplicating.
 */
export function eventUid(date: string, host: string): string {
  return `alignment-${date}@${host}`;
}

/** "7:39 AM PDT" — the crossing instant on the LA wall clock. */
export function localSunriseTime(
  crossingUtc: string,
  timeZone: string = LOS_ANGELES_TIME_ZONE,
): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(crossingUtc));
}

/** Wording keyed to the score, consistent with the verdict copy. */
function alignmentPhrase(score: number): string {
  return score > 0
    ? "the sun rises in the notch"
    : "the sun clears the ridge outside the notch";
}

interface FeedMorning extends AlmanacDay {
  crossingUtc: string;
}

/** The window mornings of `year` and `year + 1`, chronological. */
function feedMornings(almanac: Almanac, firstYear: number): FeedMorning[] {
  return almanac.days.filter((day): day is FeedMorning => {
    if (day.windowId === null || day.crossingUtc === null) return false;
    const year = Number(day.date.slice(0, 4));
    return year === firstYear || year === firstYear + 1;
  });
}

/** Renders the whole feed as an RFC 5545 string. */
export function buildCalendarFeed(options: CalendarFeedOptions): string {
  const { almanac, now, host } = options;
  const timeZone = almanac.timeZone || LOS_ANGELES_TIME_ZONE;
  const currentYear = Number(zonedDateString(now, timeZone).slice(0, 4));

  const calendar = ical({
    name: CALENDAR_NAME,
    prodId: { company: host, product: CALENDAR_NAME, language: "EN" },
    method: ICalCalendarMethod.PUBLISH,
    description:
      "Mornings when the sunrise lines up with the notch on the ridge.",
  });

  for (const day of feedMornings(almanac, currentYear)) {
    const start = new Date(day.crossingUtc);
    const sunrise = localSunriseTime(day.crossingUtc, timeZone);
    const azimuth =
      day.crossingAzimuthDeg === null
        ? ""
        : `Azimuth ${day.crossingAzimuthDeg}° true.\n`;
    calendar.createEvent({
      id: eventUid(day.date, host),
      start,
      end: new Date(start.getTime() + EVENT_DURATION_MINUTES * 60_000),
      summary: `Sunrise through the notch — score ${day.score}, sunrise ${sunrise}`,
      description:
        `Alignment score ${day.score}/100 — ${alignmentPhrase(day.score)}.\n` +
        `Sunrise (upper limb clears the ridge): ${sunrise}.\n` +
        azimuth +
        `Notch: ${almanac.notch.candidateId}.\n` +
        `Details: https://${host}/`,
      url: `https://${host}/`,
    });
  }

  return calendar.toString();
}
