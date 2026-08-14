/**
 * Client entry: mounts the silhouette scene and the date scrubber into #app
 * (R2). The horizon profile, the almanac, and the notch selection are all
 * static JSON bundled at build time (KTD4); `scripts/build-almanac.ts` must
 * have run before this bundle builds.
 *
 * Mount seam: everything U5 owns renders inside `[data-slot="silhouette"]`;
 * the empty `[data-slot="verdict"]` section is reserved for the U7 verdict
 * panel, which R6 places as the first line of copy under the silhouette.
 */

import "./styles.css";

import climatologyJson from "../config/climatology.json";
import notchConfigJson from "../config/notch.json";
import siteJson from "../config/site.json";
import viewpointJson from "../config/viewpoint.json";
import almanacJson from "../data/almanac.json";
import candidatesJson from "../data/candidates.json";
import horizonJson from "../data/horizon.json";
import { zonedDateString, type Almanac } from "./lib/almanac.ts";
import type { ObserverLocation } from "./lib/astronomy.ts";
import type { HorizonProfile, NotchCandidate } from "./lib/horizon.ts";
import { createValidationBanner } from "./banner.ts";
import { parseNotchConfig, resolveNotch } from "./lib/notch-config.ts";
import { createScrubber } from "./scrubber.ts";
import { createSilhouette } from "./silhouette.ts";
import { createVerdictPanel } from "./verdict-panel.ts";

const profile = horizonJson as HorizonProfile;
const almanac = almanacJson as unknown as Almanac;
const observer: ObserverLocation = {
  latitude: viewpointJson.latitude,
  longitude: viewpointJson.longitude,
  elevationMeters: viewpointJson.eyeElevationM,
};

// Loud-fail resolution (KTD13): a notch id that no longer exists must break
// the page visibly, never render a silhouette against the wrong geometry.
const notch = resolveNotch(
  parseNotchConfig(notchConfigJson),
  candidatesJson as NotchCandidate[],
);
if (notch.candidateId !== almanac.notch.candidateId) {
  throw new Error(
    `config/notch.json selects ${notch.candidateId} but data/almanac.json was ` +
      `built for ${almanac.notch.candidateId} — rerun the almanac build`,
  );
}

/** Today on the LA calendar, clamped into the almanac span. */
function defaultDate(): string {
  const today = zonedDateString(new Date(), almanac.timeZone);
  if (today < almanac.startDate) return almanac.startDate;
  if (today > almanac.endDate) return almanac.endDate;
  return today;
}

export function mountApp(root: HTMLElement): void {
  const header = document.createElement("header");
  const heading = document.createElement("h1");
  heading.textContent = "Sunrise Through the Notch";
  const tagline = document.createElement("p");
  tagline.textContent =
    "Goat Hill, Kirkland — watching the V in the Cascades due east.";
  header.append(heading, tagline);

  const silhouette = createSilhouette({ profile, almanac, observer });
  const scrubber = createScrubber({
    startDate: almanac.startDate,
    endDate: almanac.endDate,
    initialDate: defaultDate(),
    onDateChange: (date) => silhouette.setDate(date),
  });
  silhouette.setDate(scrubber.getDate());

  const scene = document.createElement("section");
  scene.dataset["slot"] = "silhouette";
  scene.append(silhouette.element, scrubber.element);

  // The U7 verdict panel (R6: first copy adjacent to the scene).
  const verdictSlot = document.createElement("section");
  verdictSlot.dataset["slot"] = "verdict";
  verdictSlot.append(
    createVerdictPanel({
      almanac,
      siteHost: siteJson.host,
      climatology: climatologyJson,
    }).element,
  );

  // U11 (KTD13): while validated is false, an unvalidated-geometry banner
  // leads the page; createValidationBanner returns null once validated.
  const banner = createValidationBanner(notch);
  root.replaceChildren(
    ...(banner ? [banner] : []),
    header,
    scene,
    verdictSlot,
  );
}

const app = document.querySelector<HTMLElement>("#app");
if (!app) {
  throw new Error("missing #app mount point in index.html");
}
mountApp(app);
