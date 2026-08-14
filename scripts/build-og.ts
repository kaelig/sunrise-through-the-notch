/**
 * U9 social-card build step (R16, KTD11).
 *
 * Renders the 1200×630 Open Graph card to `public/social-card.png` at BUILD
 * time — never in a function: crawlers cache cards long after a forecast goes
 * stale, and rendering here keeps the resvg native binary out of the Lambda
 * bundle. The card shows the real horizon silhouette (via the same pure
 * `src/lib/silhouette-path.ts` module the page renders, KTD11 — the terrain is
 * never redrawn by hand), the notch highlighted with a sun disc rising in it,
 * the NEXT alignment window's dates relative to the build clock, and a
 * one-line astronomy-only pitch. The caption is weather-independent by
 * construction: no forecast, cloud, or visibility vocabulary, so a cached
 * preview can never carry a stale forecast.
 *
 * Pipeline: satori (JSX-free object tree) → SVG → resvg → PNG. The pure parts
 * — caption derivation, date formatting, the scene SVG, the satori element
 * tree — are exported for tests; only `main` touches the filesystem. Run
 * directly with `node scripts/build-og.ts` (after `node scripts/build-almanac.ts`,
 * which writes the gitignored data/almanac.json this step reads).
 *
 * ## Fonts
 *
 * satori requires raw font data and this build must work identically on macOS
 * and Netlify's Linux images with no network fetches and no new dependencies.
 * The least-bad option — chosen over reading OS fonts (breaks Linux builds)
 * or fetching at build time (breaks determinism and the no-network rule) — is
 * embedding a small subset of the Inter typeface (Regular and SemiBold) as
 * base64 constants at the bottom of this file. The subset covers printable
 * ASCII (U+0020–007E) plus – — ’ (U+2013, U+2014, U+2019); ~9.5 KB per
 * weight. Inter is © The Inter Project Authors (rsms.me/inter), licensed
 * under the SIL Open Font License 1.1, which permits embedding and
 * redistribution. Subset produced with fonttools pyftsubset from the Inter
 * v4.1 release.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { Resvg } from "@resvg/resvg-js";
import satori from "satori";

import {
  upcomingWindow,
  zonedDateString,
  type Almanac,
  type AlmanacWindow,
} from "../src/lib/almanac.ts";
import { horizonElevationAt, type HorizonProfile } from "../src/lib/horizon.ts";
import type { NotchGeometry } from "../src/lib/scoring.ts";
import {
  azimuthToX,
  elevationToY,
  ridgeLinePathData,
  silhouettePathData,
  type SilhouetteMapping,
} from "../src/lib/silhouette-path.ts";

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

export const CARD_HEADLINE = "Sunrise Through the Notch";

/** Astronomy-only pitch (R16) — never mention weather; tests enforce it. */
export const CARD_PITCH =
  "The sun rises inside the V in the Cascades — mornings worth waking for.";

/**
 * The card's terrain scene: the full 60–120° sweep across the card width,
 * elevation window −0.3°..3° over the lower 300px (the group is translated to
 * the card bottom in `sceneSvg`).
 */
export const SCENE_MAPPING: SilhouetteMapping = {
  width: CARD_WIDTH,
  height: 300,
  azimuthMinDeg: 60,
  azimuthMaxDeg: 120,
  elevationMinDeg: -0.3,
  elevationMaxDeg: 3,
};

/** The three text lines the card carries. */
export interface CardContent {
  headline: string;
  dateRange: string;
  pitch: string;
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

function formatDay(date: string, withYear: boolean): string {
  const [year, month, day] = date.split("-").map(Number);
  const name = month !== undefined ? MONTHS[month - 1] : undefined;
  if (name === undefined || year === undefined || day === undefined) {
    throw new Error(`not a YYYY-MM-DD date: ${date}`);
  }
  return `${name} ${day}${withYear ? `, ${year}` : ""}`;
}

/** "Mar 11 – Mar 30, 2027", or both years when the window straddles New Year. */
export function formatWindowRange(firstDate: string, lastDate: string): string {
  const sameYear = firstDate.slice(0, 4) === lastDate.slice(0, 4);
  return `${formatDay(firstDate, !sameYear)} – ${formatDay(lastDate, true)}`;
}

/**
 * The caption for the build clock's date: the window in progress if there is
 * one, otherwise the next to come (R7 semantics via `upcomingWindow`). Fails
 * loudly when the almanac holds no remaining window — a rolling five-year span
 * always should (windows exist through the span's end), so this means the
 * almanac is stale or broken.
 */
export function deriveCardContent(almanac: Almanac, onDate: string): CardContent {
  const window: AlmanacWindow | undefined = upcomingWindow(almanac, onDate);
  if (!window) {
    throw new Error(
      `no alignment window on or after ${onDate} in the almanac ` +
        `(${almanac.startDate}..${almanac.endDate}) — rebuild data/almanac.json`,
    );
  }
  return {
    headline: CARD_HEADLINE,
    dateRange: formatWindowRange(window.firstDate, window.lastDate),
    pitch: CARD_PITCH,
  };
}

/**
 * The full-card background scene as an SVG string: pre-dawn sky gradient, the
 * real silhouette closed to the card bottom, the notch's ridge line
 * highlighted, and a sun disc (with glow) rising at the notch center — drawn
 * behind the terrain so the ridge cuts its lower limb.
 */
export function sceneSvg(profile: HorizonProfile, notch: NotchGeometry): string {
  const mapping = SCENE_MAPPING;
  const terrainTop = CARD_HEIGHT - mapping.height;

  const silhouette = silhouettePathData(profile, mapping);
  const notchRidge = ridgeLinePathData(
    profile,
    mapping,
    notch.azimuthLeft,
    notch.azimuthRight,
  );

  const sunX = azimuthToX(mapping, notch.azimuthCenter);
  const floorY = elevationToY(
    mapping,
    horizonElevationAt(profile, notch.azimuthCenter),
  );
  const sunY = floorY - 10;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" ` +
    `viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">` +
    `<defs>` +
    `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="#081120"/>` +
    `<stop offset="0.45" stop-color="#16263e"/>` +
    `<stop offset="0.7" stop-color="#3d3a52"/>` +
    `<stop offset="0.88" stop-color="#8a4f36"/>` +
    `<stop offset="1" stop-color="#d97f45"/>` +
    `</linearGradient>` +
    `<radialGradient id="glow">` +
    `<stop offset="0" stop-color="#ffd9a0" stop-opacity="0.9"/>` +
    `<stop offset="0.5" stop-color="#f2a45f" stop-opacity="0.45"/>` +
    `<stop offset="1" stop-color="#f2a45f" stop-opacity="0"/>` +
    `</radialGradient>` +
    `</defs>` +
    `<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#sky)"/>` +
    `<g transform="translate(0 ${terrainTop})">` +
    `<circle cx="${sunX}" cy="${sunY}" r="130" fill="url(#glow)"/>` +
    `<circle cx="${sunX}" cy="${sunY}" r="30" fill="#ffe3a3"/>` +
    `<path d="${silhouette}" fill="#0b131f"/>` +
    `<path d="${notchRidge}" fill="none" stroke="#ffb257" stroke-width="3.5" ` +
    `stroke-linecap="round" stroke-linejoin="round"/>` +
    `</g>` +
    `</svg>`
  );
}

/** A satori element: JSX-free object syntax. */
export interface CardNode {
  type: string;
  props: {
    style?: Record<string, string | number>;
    src?: string;
    width?: number;
    height?: number;
    children?: CardNode | string | (CardNode | string)[];
  };
}

function h(
  type: string,
  props: Omit<CardNode["props"], "children">,
  ...children: (CardNode | string)[]
): CardNode {
  const node: CardNode = { type, props: { ...props } };
  if (children.length === 1) node.props.children = children[0];
  else if (children.length > 1) node.props.children = children;
  return node;
}

/**
 * The satori element tree: the scene SVG as a full-bleed background image
 * (data URI — satori renders inline images, and the SVG itself came from the
 * pure path module), with the three caption lines laid over the sky.
 */
export function buildCardElement(scene: string, content: CardContent): CardNode {
  const sceneUri = `data:image/svg+xml;base64,${Buffer.from(scene).toString("base64")}`;
  return h(
    "div",
    {
      style: {
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        display: "flex",
        position: "relative",
        fontFamily: "Inter",
      },
    },
    h("img", {
      src: sceneUri,
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      style: { position: "absolute", top: 0, left: 0 },
    }),
    h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          position: "absolute",
          top: 72,
          left: 80,
          width: CARD_WIDTH - 160,
        },
      },
      h(
        "div",
        {
          style: {
            fontSize: 64,
            fontWeight: 600,
            color: "#f5f7fa",
            letterSpacing: "-1px",
          },
        },
        content.headline,
      ),
      h(
        "div",
        {
          style: {
            fontSize: 44,
            fontWeight: 600,
            color: "#ffc46b",
            marginTop: 26,
          },
        },
        content.dateRange,
      ),
      h(
        "div",
        {
          style: {
            fontSize: 30,
            fontWeight: 400,
            color: "#c7d2e0",
            marginTop: 22,
            lineHeight: 1.4,
          },
        },
        content.pitch,
      ),
    ),
  );
}

/** satori element tree → SVG → resvg → PNG bytes. */
export async function renderCardPng(
  profile: HorizonProfile,
  notch: NotchGeometry,
  content: CardContent,
): Promise<Uint8Array> {
  const element = buildCardElement(sceneSvg(profile, notch), content);
  const svg = await satori(element as Parameters<typeof satori>[0], {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts: [
      { name: "Inter", data: fontBuffer(INTER_REGULAR_B64), weight: 400, style: "normal" },
      { name: "Inter", data: fontBuffer(INTER_SEMIBOLD_B64), weight: 600, style: "normal" },
    ],
  });
  const rendered = new Resvg(svg).render();
  if (rendered.width !== CARD_WIDTH || rendered.height !== CARD_HEIGHT) {
    throw new Error(
      `rendered card is ${rendered.width}x${rendered.height}, ` +
        `expected ${CARD_WIDTH}x${CARD_HEIGHT}`,
    );
  }
  return rendered.asPng();
}

function readJson(path: string, hint: string): unknown {
  if (!existsSync(path)) {
    throw new Error(`missing ${path} — ${hint}`);
  }
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (cause) {
    throw new Error(`invalid JSON in ${path}: ${(cause as Error).message}`);
  }
}

function readAlmanac(path: string): Almanac {
  const raw = readJson(path, "run `node scripts/build-almanac.ts` first");
  if (typeof raw !== "object" || raw === null) {
    throw new Error(`invalid ${path}: expected the almanac object`);
  }
  const almanac = raw as Almanac;
  if (!Array.isArray(almanac.windows) || typeof almanac.notch !== "object") {
    throw new Error(`invalid ${path}: missing windows or notch`);
  }
  return almanac;
}

function readHorizonProfile(path: string): HorizonProfile {
  const raw = readJson(path, "run `npm run horizon` first");
  const profile = raw as HorizonProfile;
  if (
    typeof profile.azimuthStart !== "number" ||
    typeof profile.azimuthStep !== "number" ||
    !Array.isArray(profile.elevations) ||
    profile.elevations.length === 0
  ) {
    throw new Error(`invalid ${path}: not a horizon profile`);
  }
  return profile;
}

async function main(): Promise<void> {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const almanac = readAlmanac(join(root, "data", "almanac.json"));
  const profile = readHorizonProfile(join(root, "data", "horizon.json"));

  // Build-time clock, on the almanac's own calendar (KTD9).
  const today = zonedDateString(new Date(), almanac.timeZone);
  const content = deriveCardContent(almanac, today);
  console.log(`social card: "${content.dateRange}" (build date ${today})`);

  const png = await renderCardPng(profile, almanac.notch, content);

  const outputPath = join(root, "public", "social-card.png");
  mkdirSync(join(root, "public"), { recursive: true });
  writeFileSync(outputPath, png);
  console.log(
    `wrote public/social-card.png (${CARD_WIDTH}x${CARD_HEIGHT}, ${png.byteLength} bytes)`,
  );
}

function fontBuffer(base64: string): ArrayBuffer {
  const bytes = Buffer.from(base64, "base64");
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/**
 * Inter Regular and SemiBold, subset to U+0020–007E, U+2013, U+2014, U+2019.
 * © The Inter Project Authors (https://rsms.me/inter), SIL Open Font License
 * 1.1 (https://openfontlicense.org). Embedded so the build is deterministic
 * and host-independent — see the file header.
 */
const INTER_REGULAR_B64 = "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";

const INTER_SEMIBOLD_B64 = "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";

const isMain =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  await main();
}
