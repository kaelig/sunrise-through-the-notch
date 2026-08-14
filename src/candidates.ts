/**
 * Candidates page (U11, R1, F3, KTD13): renders every notch candidate the
 * terrain pipeline enumerated so the owner can pick the one they have actually
 * seen from Goat Hill. Each card carries the candidate's geometry, a
 * mini-silhouette of its stretch of ridge (reusing the pure U5 path module),
 * and the exact id to put in config/notch.json; the currently configured
 * candidate is visibly marked. The page also states the seed bearing toward
 * the South Fork Tolt Reservoir anchor and which candidate contains it.
 *
 * Mount seam: the entry mount at the bottom is guarded (not thrown) because
 * unit tests import this module without candidates.html's DOM around it.
 */

import "./styles.css";

import notchConfigJson from "../config/notch.json";
import viewpointJson from "../config/viewpoint.json";
import candidatesJson from "../data/candidates.json";
import horizonJson from "../data/horizon.json";
import type { HorizonProfile, NotchCandidate } from "./lib/horizon.ts";
import { parseNotchConfig, type NotchConfig } from "./lib/notch-config.ts";
import {
  ridgeLinePathData,
  silhouettePathData,
  type SilhouetteMapping,
} from "./lib/silhouette-path.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Direction anchor from the plan (South Fork Tolt Reservoir), R1 seed. */
const SEED_ANCHOR = { latitude: 47.701505, longitude: -121.65336 };

const DEG = Math.PI / 180;

/**
 * Initial great-circle bearing from point 1 toward point 2, degrees true —
 * the same formula the terrain pipeline uses to report the seed bearing
 * (scripts/build-horizon.ts, which cannot be imported here because it pulls
 * in Node-only modules).
 */
export function initialBearingDeg(
  lat1Deg: number,
  lon1Deg: number,
  lat2Deg: number,
  lon2Deg: number,
): number {
  const phi1 = lat1Deg * DEG;
  const phi2 = lat2Deg * DEG;
  const deltaLambda = (lon2Deg - lon1Deg) * DEG;
  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
  return ((Math.atan2(y, x) / DEG) + 360) % 360;
}

/** Candidates whose shoulder span contains the given bearing. */
export function candidatesContaining(
  candidates: readonly NotchCandidate[],
  bearingDeg: number,
): NotchCandidate[] {
  return candidates.filter(
    (candidate) =>
      candidate.azimuthLeft <= bearingDeg && bearingDeg <= candidate.azimuthRight,
  );
}

/**
 * The mini-silhouette's window onto the profile: the candidate's azimuth span
 * padded by a quarter of its width (at least 1°) each side, clamped to the
 * sampled sweep; the elevation window hugs the terrain inside that span.
 */
export function miniSilhouetteMapping(
  candidate: NotchCandidate,
  profile: HorizonProfile,
): SilhouetteMapping {
  const { azimuthStart, azimuthStep, elevations } = profile;
  const azimuthEnd = azimuthStart + (elevations.length - 1) * azimuthStep;
  const pad = Math.max(1, candidate.widthDeg * 0.25);
  const azimuthMinDeg = Math.max(azimuthStart, candidate.azimuthLeft - pad);
  const azimuthMaxDeg = Math.min(azimuthEnd, candidate.azimuthRight + pad);

  let low = Infinity;
  let high = -Infinity;
  for (let index = 0; index < elevations.length; index += 1) {
    const azimuth = azimuthStart + index * azimuthStep;
    if (azimuth < azimuthMinDeg || azimuth > azimuthMaxDeg) continue;
    const elevation = elevations[index]!;
    if (elevation < low) low = elevation;
    if (elevation > high) high = elevation;
  }
  if (!Number.isFinite(low)) {
    low = 0;
    high = 1;
  }

  return {
    width: 320,
    height: 96,
    azimuthMinDeg,
    azimuthMaxDeg,
    elevationMinDeg: low - 0.2,
    elevationMaxDeg: Math.max(high + 0.2, low + 0.6),
  };
}

export interface CandidatesPageOptions {
  profile: HorizonProfile;
  candidates: readonly NotchCandidate[];
  config: NotchConfig;
  seedBearingDeg: number;
}

const degrees = (value: number): string => `${value.toFixed(2)}°`;

function metadataList(candidate: NotchCandidate): HTMLDListElement {
  const list = document.createElement("dl");
  list.className = "candidate-meta";
  const rows: [string, string][] = [
    [
      "Azimuth range",
      `${degrees(candidate.azimuthLeft)}–${degrees(candidate.azimuthRight)} true`,
    ],
    ["Center", `${degrees(candidate.azimuthCenter)} true`],
    ["Width", degrees(candidate.widthDeg)],
    ["Depth", degrees(candidate.depthDeg)],
    ["Floor elevation", degrees(candidate.floorElevationDeg)],
    ["Distance to ridge", `${candidate.distanceKm.toFixed(1)} km`],
  ];
  for (const [term, detail] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = term;
    const dd = document.createElement("dd");
    dd.textContent = detail;
    list.append(dt, dd);
  }
  return list;
}

function miniSilhouette(
  candidate: NotchCandidate,
  profile: HorizonProfile,
): SVGSVGElement {
  const mapping = miniSilhouetteMapping(candidate, profile);
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "candidate-mini");
  svg.setAttribute("viewBox", `0 0 ${mapping.width} ${mapping.height}`);
  svg.setAttribute("role", "img");
  svg.setAttribute(
    "aria-label",
    `Ridge silhouette around ${candidate.id}, azimuths ` +
      `${degrees(mapping.azimuthMinDeg)} to ${degrees(mapping.azimuthMaxDeg)}`,
  );

  // The full profile through a window mapped to this candidate's span; points
  // outside the viewBox are clipped by the SVG viewport (same trick as the
  // sun track exiting the U5 scene).
  const terrain = document.createElementNS(SVG_NS, "path");
  terrain.setAttribute("class", "terrain");
  terrain.setAttribute("d", silhouettePathData(profile, mapping));

  const highlight = document.createElementNS(SVG_NS, "path");
  highlight.setAttribute("class", "notch-highlight");
  highlight.setAttribute(
    "d",
    ridgeLinePathData(profile, mapping, candidate.azimuthLeft, candidate.azimuthRight),
  );

  svg.append(terrain, highlight);
  return svg;
}

function candidateCard(
  candidate: NotchCandidate,
  profile: HorizonProfile,
  selected: boolean,
): HTMLLIElement {
  const item = document.createElement("li");
  item.className = selected ? "candidate candidate--selected" : "candidate";
  item.dataset["candidateId"] = candidate.id;

  const heading = document.createElement("h2");
  heading.className = "candidate-heading";
  const idCode = document.createElement("code");
  idCode.textContent = candidate.id;
  heading.append(idCode);
  if (selected) {
    const badge = document.createElement("span");
    badge.className = "candidate-selected-badge";
    badge.textContent = "Currently selected";
    heading.append(" ", badge);
  }

  const configHint = document.createElement("p");
  configHint.className = "candidate-config-hint";
  configHint.append("To select this notch, set config/notch.json to ");
  const hintCode = document.createElement("code");
  hintCode.textContent = `{ "candidateId": "${candidate.id}", "validated": false }`;
  configHint.append(hintCode, " and redeploy.");

  item.append(
    heading,
    miniSilhouette(candidate, profile),
    metadataList(candidate),
    configHint,
  );
  return item;
}

export function createCandidatesPage(
  options: CandidatesPageOptions,
): HTMLElement {
  const { profile, candidates, config, seedBearingDeg } = options;

  const page = document.createElement("div");
  page.className = "candidates-page";

  const header = document.createElement("header");
  const heading = document.createElement("h1");
  heading.textContent = "Notch candidates";
  const intro = document.createElement("p");
  intro.textContent =
    "Every candidate notch the terrain pipeline found in the eastern sweep " +
    "(60–120° true) from the Goat Hill viewpoint. Pick the V you have " +
    "actually seen, put its id in config/notch.json, and redeploy — the " +
    "homepage silhouette, almanac, and calendar feed all follow the " +
    "configured candidate.";
  header.append(heading, intro);

  const seedNote = document.createElement("p");
  seedNote.className = "seed-note";
  const containing = candidatesContaining(candidates, seedBearingDeg);
  const containingText =
    containing.length === 0
      ? "no candidate's span contains it"
      : `contained by ${containing.map((candidate) => candidate.id).join(", ")}`;
  seedNote.textContent =
    `Seed bearing toward the South Fork Tolt Reservoir anchor: ` +
    `${seedBearingDeg.toFixed(2)}° true — ${containingText}.`;

  const list = document.createElement("ul");
  list.className = "candidate-list";
  for (const candidate of candidates) {
    list.append(
      candidateCard(candidate, profile, candidate.id === config.candidateId),
    );
  }

  const back = document.createElement("p");
  const backLink = document.createElement("a");
  backLink.href = "/";
  backLink.textContent = "Back to the homepage";
  back.append(backLink);

  page.append(header, seedNote, list, back);
  return page;
}

// Guarded mount (see module comment): candidates.html provides the root.
const root = document.querySelector<HTMLElement>("#candidates-app");
if (root) {
  const seedBearingDeg = initialBearingDeg(
    viewpointJson.latitude,
    viewpointJson.longitude,
    SEED_ANCHOR.latitude,
    SEED_ANCHOR.longitude,
  );
  root.replaceChildren(
    createCandidatesPage({
      profile: horizonJson as HorizonProfile,
      candidates: candidatesJson as NotchCandidate[],
      config: parseNotchConfig(notchConfigJson),
      seedBearingDeg,
    }),
  );
}
