/**
 * Renders the horizon silhouette scene into the page (R2, KTD12): the filled
 * terrain, the highlighted notch, the sun's rise path for the selected date,
 * and the ridge-crossing marker.
 *
 * Division of authority (KTD5): the ALMANAC is authoritative for the published
 * crossing time and the marker position; the client-side astronomy bundled
 * here draws only the shape of the sun's track. The two are asserted to agree
 * within a minute by the KTD5 consistency tests.
 */

import {
  LOS_ANGELES_TIME_ZONE,
  almanacDay,
  zonedMidnightUtc,
  type Almanac,
} from "./lib/almanac.ts";
import { sunPathForDate, type ObserverLocation } from "./lib/astronomy.ts";
import { horizonElevationAt, type HorizonProfile } from "./lib/horizon.ts";
import {
  DEFAULT_SILHOUETTE_MAPPING,
  azimuthToX,
  elevationToY,
  ridgeLinePathData,
  silhouettePathData,
  splitTrackAtRidge,
  trackPathData,
  type SilhouetteMapping,
} from "./lib/silhouette-path.ts";
import { formatCalendarDate } from "./scrubber.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

/** "7:07 AM PDT" for the published ridge-crossing time. */
const timeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: LOS_ANGELES_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

export interface SilhouetteOptions {
  profile: HorizonProfile;
  almanac: Almanac;
  observer: ObserverLocation;
  mapping?: SilhouetteMapping;
  /**
   * Injectable for tests; defaults to the window's matchMedia when present.
   * Guarded so the module also constructs in DOM-less-adjacent environments.
   */
  matchMedia?: (query: string) => { matches: boolean };
}

export interface SilhouetteView {
  /** A <figure> containing the SVG scene and its caption. */
  element: HTMLElement;
  /** Renders the given almanac date (YYYY-MM-DD, must be within the span). */
  setDate(date: string): void;
}

function svgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  className?: string,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (className !== undefined) node.setAttribute("class", className);
  return node;
}

export function createSilhouette(options: SilhouetteOptions): SilhouetteView {
  const {
    profile,
    almanac,
    observer,
    mapping = DEFAULT_SILHOUETTE_MAPPING,
  } = options;
  const notch = almanac.notch;

  const element = document.createElement("figure");
  element.className = "silhouette";

  // prefers-reduced-motion (guarded): the CSS media query handles live
  // changes; this class makes the state assertable and covers test doubles.
  const queryMedia =
    options.matchMedia ??
    (typeof matchMedia === "function" ? matchMedia : undefined);
  if (queryMedia?.("(prefers-reduced-motion: reduce)").matches) {
    element.classList.add("silhouette--reduced-motion");
  }

  const svg = svgElement("svg");
  svg.setAttribute("viewBox", `0 0 ${mapping.width} ${mapping.height}`);
  svg.setAttribute("role", "img");
  svg.setAttribute(
    "aria-label",
    "Eastern horizon silhouette from Goat Hill with the sun's rise path for the selected date",
  );

  // Notch band: a translucent full-height column between the shoulders.
  const band = svgElement("rect", "notch-band");
  const bandLeft = azimuthToX(mapping, notch.azimuthLeft);
  band.setAttribute("x", String(bandLeft));
  band.setAttribute("y", "0");
  band.setAttribute("width", String(azimuthToX(mapping, notch.azimuthRight) - bandLeft));
  band.setAttribute("height", String(mapping.height));

  const terrain = svgElement("path", "terrain");
  terrain.setAttribute("d", silhouettePathData(profile, mapping));

  // Notch highlight: the ridge line between the shoulders, stroked.
  const highlight = svgElement("path", "notch-highlight");
  highlight.setAttribute(
    "d",
    ridgeLinePathData(profile, mapping, notch.azimuthLeft, notch.azimuthRight),
  );

  const trackBelow = svgElement("path", "sun-track--below-ridge");
  const trackAbove = svgElement("path", "sun-track");

  const marker = svgElement("g", "crossing-marker");
  const markerDot = svgElement("circle", "crossing-marker-dot");
  markerDot.setAttribute("r", "6");
  const markerHalo = svgElement("circle", "crossing-marker-halo");
  markerHalo.setAttribute("r", "12");
  marker.append(markerHalo, markerDot);

  // The track renders behind the terrain so its below-ridge portion reads as
  // "behind the mountains"; the marker and highlight sit on top.
  svg.append(band, trackBelow, trackAbove, terrain, highlight, marker);

  const caption = document.createElement("figcaption");
  caption.className = "silhouette-caption";

  element.append(svg, caption);

  const setDate = (date: string): void => {
    const day = almanacDay(almanac, date);
    if (!day) {
      throw new Error(`date ${date} is outside the almanac span`);
    }

    // Track shape: client astronomy (KTD5), split at the ridge.
    const samples = sunPathForDate(zonedMidnightUtc(date, almanac.timeZone), observer);
    const { below, above } = splitTrackAtRidge(samples, profile);
    trackBelow.setAttribute("d", trackPathData(below, mapping));
    trackAbove.setAttribute("d", trackPathData(above, mapping));

    // Marker position and published time: the almanac, verbatim.
    if (day.crossingUtc !== null && day.crossingAzimuthDeg !== null) {
      const x = azimuthToX(mapping, day.crossingAzimuthDeg);
      const y = elevationToY(
        mapping,
        horizonElevationAt(profile, day.crossingAzimuthDeg),
      );
      marker.setAttribute("transform", `translate(${x} ${y})`);
      marker.removeAttribute("hidden");
      caption.textContent =
        `${formatCalendarDate(date)} — sun clears the ridge at ` +
        `${timeFormatter.format(new Date(day.crossingUtc))}, alignment score ${day.score}.`;
    } else {
      marker.setAttribute("hidden", "hidden");
      caption.textContent = `${formatCalendarDate(date)} — no ridge crossing computed for this morning.`;
    }
  };

  return { element, setDate };
}
