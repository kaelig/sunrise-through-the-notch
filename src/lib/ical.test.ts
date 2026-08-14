import { describe, expect, it } from "vite-plus/test";
import { sync as nodeIcalSync, type VEvent } from "node-ical";

import realAlmanac from "../../data/almanac.json" with { type: "json" };
import site from "../../config/site.json" with { type: "json" };
import handler, { config } from "../../netlify/functions/calendar.mts";
import type { Almanac, AlmanacDay, AlmanacNotch } from "./almanac.ts";
import { CALENDAR_NAME, buildCalendarFeed } from "./ical.ts";

const HOST = "sunrise-through-the-notch.netlify.app";

/** A morning that belongs to a window, for fixtures. */
interface FixtureMorning {
  date: string;
  crossingUtc: string;
  azimuthDeg: number;
  score: number;
  windowId: string;
}

const notch: AlmanacNotch = {
  candidateId: "notch-091",
  azimuthLeft: 94,
  azimuthRight: 98.4,
  azimuthCenter: 96.2,
  widthDeg: 4.4,
  validated: false,
};

/**
 * A synthetic five-year almanac: the given window mornings, plus one
 * non-window day per year so absence is testable. Gaps in `days` do not
 * matter to the feed builder, which only reads `date`, `crossingUtc`,
 * `score`, and `windowId`.
 */
function syntheticAlmanac(
  mornings: readonly FixtureMorning[],
  overrides: Partial<Almanac> = {},
): Almanac {
  const windowIds = [...new Set(mornings.map((m) => m.windowId))];
  const days: AlmanacDay[] = [
    ...mornings.map((m) => ({
      date: m.date,
      crossingUtc: m.crossingUtc,
      crossingAzimuthDeg: m.azimuthDeg,
      score: m.score,
      windowId: m.windowId,
    })),
    // Non-window mornings, one per covered year.
    ...[2026, 2027, 2028, 2029, 2030].map((year) => ({
      date: `${year}-06-15`,
      crossingUtc: `${year}-06-15T13:00:00.000Z`,
      crossingAzimuthDeg: 60,
      score: 0,
      windowId: null,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return {
    generatedAt: "2026-01-01T00:00:00.000Z",
    startYear: 2026,
    endYear: 2030,
    startDate: "2026-01-01",
    endDate: "2030-12-31",
    timeZone: "America/Los_Angeles",
    notch,
    windowThreshold: 50,
    windows: windowIds.map((id) => {
      const inWindow = mornings.filter((m) => m.windowId === id);
      const peak = inWindow.reduce((a, b) => (b.score > a.score ? b : a));
      return {
        id,
        firstDate: inWindow[0]!.date,
        lastDate: inWindow[inWindow.length - 1]!.date,
        peakDate: peak.date,
        peakScore: peak.score,
        dayCount: inWindow.length,
      };
    }),
    days,
    ...overrides,
  };
}

/** One window morning in each year 2026-2030. */
function fiveYearMornings(): FixtureMorning[] {
  return [2026, 2027, 2028, 2029, 2030].map((year) => ({
    date: `${year}-03-19`,
    crossingUtc: `${year}-03-19T14:30:00.000Z`,
    azimuthDeg: 96.2,
    score: 99.5,
    windowId: `w-${year}-03-11`,
  }));
}

function parseEvents(ics: string): VEvent[] {
  return Object.values(nodeIcalSync.parseICS(ics)).filter(
    (component): component is VEvent => component?.type === "VEVENT",
  );
}

describe("buildCalendarFeed year coverage (R9)", () => {
  it("contains exactly the window mornings of the current and next LA year", () => {
    const almanac = syntheticAlmanac(fiveYearMornings());
    const ics = buildCalendarFeed({
      almanac,
      now: new Date("2026-06-01T12:00:00-07:00"),
      host: HOST,
    });
    const events = parseEvents(ics);
    expect(events.map((e) => e.uid).sort((a, b) => a.localeCompare(b))).toEqual([
      `alignment-2026-03-19@${HOST}`,
      `alignment-2027-03-19@${HOST}`,
    ]);
    // Non-window days absent.
    expect(ics).not.toContain("2026-06-15");
  });

  it("rolls over at the LA new year against the same five-year almanac", () => {
    const almanac = syntheticAlmanac(fiveYearMornings());
    const lastOf2026 = buildCalendarFeed({
      almanac,
      now: new Date("2026-12-31T12:00:00-08:00"),
      host: HOST,
    });
    expect(parseEvents(lastOf2026).map((e) => e.uid).sort((a, b) => a.localeCompare(b))).toEqual([
      `alignment-2026-03-19@${HOST}`,
      `alignment-2027-03-19@${HOST}`,
    ]);
    const firstOf2027 = buildCalendarFeed({
      almanac,
      now: new Date("2027-01-01T12:00:00-08:00"),
      host: HOST,
    });
    expect(parseEvents(firstOf2027).map((e) => e.uid).sort((a, b) => a.localeCompare(b))).toEqual([
      `alignment-2027-03-19@${HOST}`,
      `alignment-2028-03-19@${HOST}`,
    ]);
  });

  it("uses the LA calendar date of `now`, not the UTC date", () => {
    // 02:00 UTC on Jan 1 2027 is still Dec 31 2026 in Los Angeles.
    const almanac = syntheticAlmanac(fiveYearMornings());
    const ics = buildCalendarFeed({
      almanac,
      now: new Date("2027-01-01T02:00:00Z"),
      host: HOST,
    });
    expect(parseEvents(ics).map((e) => e.uid).sort((a, b) => a.localeCompare(b))).toEqual([
      `alignment-2026-03-19@${HOST}`,
      `alignment-2027-03-19@${HOST}`,
    ]);
  });
});

describe("event content (R14)", () => {
  const almanac = syntheticAlmanac([
    {
      date: "2026-03-19",
      crossingUtc: "2026-03-19T14:39:17.000Z",
      azimuthDeg: 96.18,
      score: 99.39,
      windowId: "w-2026-03-11",
    },
  ]);
  const now = new Date("2026-02-01T12:00:00-08:00");

  it("DTSTART is the UTC crossing instant", () => {
    const ics = buildCalendarFeed({ almanac, now, host: HOST });
    expect(ics).toContain("DTSTART:20260319T143917Z");
    const [event] = parseEvents(ics);
    expect(event!.start.getTime()).toBe(
      Date.parse("2026-03-19T14:39:17.000Z"),
    );
  });

  it("summary carries the score and the LA wall-clock sunrise time", () => {
    const ics = buildCalendarFeed({ almanac, now, host: HOST });
    const [event] = parseEvents(ics);
    // 14:39:17 UTC on 2026-03-19 is 07:39 PDT.
    expect(event!.summary).toContain("99.39");
    expect(event!.summary).toContain("7:39");
  });

  it("description carries score, azimuth, in-the-notch wording, and the site", () => {
    const ics = buildCalendarFeed({ almanac, now, host: HOST });
    const [event] = parseEvents(ics);
    expect(event!.description).toContain("99.39");
    expect(event!.description).toContain("96.18");
    expect(event!.description).toContain("in the notch");
    expect(event!.description).toContain(`https://${HOST}/`);
  });

  it("UIDs are identical across two independent generations", () => {
    const first = parseEvents(
      buildCalendarFeed({ almanac, now, host: HOST }),
    ).map((e) => e.uid);
    const second = parseEvents(
      buildCalendarFeed({ almanac, now, host: HOST }),
    ).map((e) => e.uid);
    expect(first).toEqual([`alignment-2026-03-19@${HOST}`]);
    expect(second).toEqual(first);
  });
});

describe("DST-adjacent local times (KTD9)", () => {
  it("formats pre- and post-change March mornings to their correct LA wall clocks", () => {
    // DST 2027 begins Sunday 2027-03-14 in Los Angeles.
    const almanac = syntheticAlmanac([
      {
        date: "2027-03-12",
        crossingUtc: "2027-03-12T14:39:00.000Z", // 06:39 PST
        azimuthDeg: 96.2,
        score: 90,
        windowId: "w-2027-03-11",
      },
      {
        date: "2027-03-15",
        crossingUtc: "2027-03-15T13:39:00.000Z", // 06:39 PDT
        azimuthDeg: 96.2,
        score: 92,
        windowId: "w-2027-03-11",
      },
    ]);
    const ics = buildCalendarFeed({
      almanac,
      now: new Date("2027-02-01T12:00:00-08:00"),
      host: HOST,
    });
    const events = parseEvents(ics).sort((a, b) =>
      a.start.getTime() - b.start.getTime(),
    );
    expect(events[0]!.summary).toContain("6:39");
    expect(events[0]!.summary).toContain("PST");
    expect(events[1]!.summary).toContain("6:39");
    expect(events[1]!.summary).toContain("PDT");
  });
});

describe("output validity (RFC 5545)", () => {
  it("declares METHOD:PUBLISH and the calendar name", () => {
    const ics = buildCalendarFeed({
      almanac: syntheticAlmanac(fiveYearMornings()),
      now: new Date("2026-06-01T12:00:00-07:00"),
      host: HOST,
    });
    expect(ics).toContain("METHOD:PUBLISH");
    expect(ics).toContain(CALENDAR_NAME);
  });

  it("round-trips the real generated almanac through node-ical", () => {
    const almanac = realAlmanac as Almanac;
    const ics = buildCalendarFeed({
      almanac,
      now: new Date(`${almanac.startYear}-06-01T12:00:00-07:00`),
      host: HOST,
    });
    const events = parseEvents(ics);
    const expected = almanac.days.filter(
      (day) =>
        day.windowId !== null &&
        Number(day.date.slice(0, 4)) <= almanac.startYear + 1,
    );
    expect(events.length).toBe(expected.length);
    expect(events.length).toBeGreaterThan(0);
  });

  it("escapes hostile text and emits no raw CRLF outside line folds", () => {
    const hostile = 'evil;notch,id "with"\r\nCRLF\nand more';
    const almanac = syntheticAlmanac(
      [
        {
          date: "2026-03-19",
          crossingUtc: "2026-03-19T14:39:17.000Z",
          azimuthDeg: 96.18,
          score: 99.39,
          windowId: "w-2026-03-11",
        },
      ],
      { notch: { ...notch, candidateId: hostile } },
    );
    const ics = buildCalendarFeed({
      almanac,
      now: new Date("2026-02-01T12:00:00-08:00"),
      host: HOST,
    });
    // Every LF is part of a CRLF pair, and every CRLF starts a new
    // property line or a fold (continuation starting with whitespace).
    expect(ics).not.toMatch(/(?<!\r)\n/);
    for (const line of ics.split("\r\n")) {
      expect(line).not.toContain("\r");
    }
    // The hostile payload's own line break survives only in escaped form.
    expect(ics).not.toMatch(/CRLF\r\n(?![ \t])/);
    const [event] = parseEvents(ics);
    expect(event!.description).toContain("evil;notch,id");
  });
});

describe("calendar function shell (KTD10, R15)", () => {
  it("serves the feed at /calendar.ics with the required headers", async () => {
    const response = await handler(
      new Request("http://localhost/calendar.ics"),
    );
    expect(config.path).toBe("/calendar.ics");
    expect(response.headers.get("Content-Type")).toBe(
      "text/calendar; charset=utf-8",
    );
    expect(response.headers.get("Netlify-CDN-Cache-Control")).toBe(
      "public, durable, s-maxage=86400",
    );
    expect(response.headers.get("Netlify-Vary")).toBe("query=");
    const ics = await response.text();
    expect(ics).toContain("METHOD:PUBLISH");
    expect(parseEvents(ics).length).toBeGreaterThan(0);
  });

  it("takes UIDs from config/site.json even with a spoofed Host header", async () => {
    const response = await handler(
      new Request("https://evil.example/calendar.ics?tz=evil&x=1", {
        headers: { host: "evil.example", "x-forwarded-host": "evil.example" },
      }),
    );
    const ics = await response.text();
    expect(ics).toContain(`@${site.host}`);
    expect(ics).not.toContain("evil.example");
  });
});
