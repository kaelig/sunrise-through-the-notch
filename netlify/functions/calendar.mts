/**
 * GET /calendar.ics — the subscribable alignment calendar (R9).
 *
 * Thin shell: all logic lives in src/lib/ical.ts. The UID host is the
 * build-time constant in config/site.json, never the request's Host header
 * (KTD10). Query parameters are ignored entirely and `Netlify-Vary: query=`
 * collapses them out of the CDN cache key, so nothing a caller sends varies
 * or reaches anything (R15).
 */

import almanacJson from "../../data/almanac.json" with { type: "json" };
import site from "../../config/site.json" with { type: "json" };
import { buildCalendarFeed } from "../../src/lib/ical.ts";
import type { Almanac } from "../../src/lib/almanac.ts";

const almanac = almanacJson as Almanac;

export default async (_req: Request): Promise<Response> => {
  try {
    const body = buildCalendarFeed({
      almanac,
      now: new Date(),
      host: site.host,
    });
    return new Response(body, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Netlify-CDN-Cache-Control": "public, durable, s-maxage=86400",
        "Netlify-Vary": "query=",
      },
    });
  } catch {
    // Own the error shape: generic body, nothing echoed, briefly cacheable so
    // a persistent failure never becomes an invocation storm (KTD8 posture).
    return new Response(JSON.stringify({ error: "Calendar feed unavailable." }), {
      status: 500,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Netlify-CDN-Cache-Control": "public, durable, s-maxage=300",
        "Netlify-Vary": "query=",
      },
    });
  }
};

export const config = { path: "/calendar.ics" };
