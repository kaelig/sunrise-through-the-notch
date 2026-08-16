/**
 * The First Light scene (R2, KTD12): a full-viewport pre-dawn sky with the
 * real eastern ridge drawn edge to edge as a dark cutout, the sun's rise path,
 * and the light itself — sky gradient, horizon blooms, rim light, stars — all
 * keyed to where the sun is relative to the selected morning's published
 * ridge crossing.
 *
 * Division of authority (KTD5) is unchanged from the previous scene: the
 * ALMANAC is authoritative for the published crossing time and the sun's
 * anchor position (upper limb tangent to the ridge at the crossing azimuth at
 * t = 0); the client-side astronomy supplies only the SHAPE of the rise path
 * that the light rail sweeps along — real sun positions, applied as deltas
 * from the published instant, so the two agree exactly at t = 0.
 *
 * That shape is what lets the rail reach real night (R7, KTD8): every morning
 * derives its own floor, the offset where the sun has sunk to star saturation
 * (−11°) without leaving the palette's painted domain (its lowest keyframe is
 * −12°, below which every frame would render alike). The entrance opens from
 * that floor, dwells there long enough for the stars to register, and rises.
 *
 * The frame breathes: it always holds both the notch and the sun, zooming to
 * a telephoto V on alignment mornings and pulling wide when the sun rises far
 * north of the notch.
 *
 * Weather (R1, R2, R3; KTD3, KTD4, KTD9) rides on top of that, and only ever
 * when there is a live forecast to draw: three cloud decks composited between
 * the sky gradient and the sun's blooms, tinted from the stops the scene is
 * painting this very frame, with the disc, the blooms, the rim, the haze and
 * the star field all multiplied down by what the cover lets through. With no
 * outlook the multipliers are 1 and every band is dark — the painted sky is
 * exactly what it was before any of this existed.
 */

import {
  almanacDay,
  formatCrossingTime,
  type Almanac,
} from "./lib/almanac.ts";
import {
  SOLAR_SEMIDIAMETER_DEG,
  sunPosition,
  type ObserverLocation,
} from "./lib/astronomy.ts";
import {
  CLOUD_BAND_IDS,
  CLOUD_BAND_SLOTS,
  cloudBands,
  cloudCoverage,
  cloudPuffs,
  ridgeObscuration,
  sheetOpacity,
  starTransmittance,
  sunTransmittance,
  visiblePuffCount,
  type CloudBandId,
} from "./lib/cloud-sky.ts";
import { horizonElevationAt, type HorizonProfile } from "./lib/horizon.ts";
import { lcg } from "./lib/rng.ts";
import {
  bloomAt,
  skyStopsAt,
  smoothstep,
  terrainColorAt,
} from "./lib/sky-palette.ts";
import type { CloudSample, MorningOutlook } from "./lib/weather.ts";
import { formatCalendarDate } from "./scrubber.ts";
import { SVG_NS, svgElement } from "./svg-dom.ts";

/** Upper-limb-to-lower-limb solar diameter, degrees of arc. */
const SUN_DIAMETER_DEG = SOLAR_SEMIDIAMETER_DEG * 2;

/**
 * Seconds for one deck to travel a full viewport width, before the band's own
 * puff field scales it. High cirrus streams, the low deck barely moves.
 */
const CLOUD_DRIFT_SECONDS: Readonly<Record<CloudBandId, number>> = {
  high: 150,
  mid: 112,
  low: 190,
};

/** Where the light comes to rest: two minutes past the published crossing. */
export const REST_LIGHT_T = 2;

/**
 * The light rail's upper bound, and the fallback lower bound for a morning
 * with no published crossing (where the sun model is a frozen −12° and the
 * rail has nothing to derive a floor from). Every crossing morning derives
 * its own floor instead — see `lightFloorFor`.
 */
export const LIGHT_T_MIN = -45;
export const LIGHT_T_MAX = 15;

/**
 * The rail's one clamp: the ceiling is fixed, the floor belongs to the morning
 * (R7, KTD8). Shared with the rail itself so a light position can never be
 * legal in the scene and out of range on the control, or the other way round.
 */
export const clampLightT = (t: number, floor: number): number =>
  Math.max(floor, Math.min(LIGHT_T_MAX, t));

/** Sun altitude at which the star field is fully out (see draw's --star-op). */
const STAR_SATURATION_ALT = -11;
/** The palette's lowest keyframe: below it every frame renders identically. */
const PAINTED_FLOOR_ALT = -12;
/** How far back the floor search will reach, minutes. */
const FLOOR_SEARCH_LIMIT = 180;

/** The entrance's sweep rate, minutes of light-t per second. */
const ENTRANCE_MIN_PER_SECOND = 45 / 2.7;
/** How long the entrance holds in the dark before the light starts to rise. */
const ENTRANCE_DWELL_MS = 900;

/**
 * The sky's own turn (R12): one rotation per sidereal day, degrees per minute.
 * The whole field pivots on the north celestial pole — due north, at the
 * observer's own latitude — so winding the light back toward night carries the
 * stars down and to the left, and letting it run to dawn lifts them up and to
 * the right, which is the way they really rise over an eastern ridge.
 */
export const SIDEREAL_DEG_PER_MIN = 0.2507;

/** The visible field: the 260 stars U4 seeded, x and y both 0..1. */
const FIELD_STARS = 260;
/**
 * How far past the frame the field reaches, in frame widths and sky heights.
 * A turn is not a translation, but from a pivot this far out it is mostly one,
 * and it runs down and to the left — so the sky that fills the frame at the
 * floor started off the RIGHT edge and above the TOP, and the field has to
 * hold it. `fieldTurn` pulls the pivot in until the deepest offset the morning
 * reaches still lands inside these margins; without them a scrub to the floor
 * would drag a bare corner into the frame.
 */
const FIELD_X_MIN = -0.06;
const FIELD_X_MAX = 1.65;
const FIELD_Y_MIN = -2.05;
/** The margins carry the visible box's own density, so the sky never thins. */
const MARGIN_STARS = Math.round(
  FIELD_STARS * ((FIELD_X_MAX - FIELD_X_MIN) * (1 - FIELD_Y_MIN) - 1),
);
/** How many offsets down the rail the pivot clamp is solved against. */
const TURN_SAMPLES = 16;

/** The seeded field's shape, so the tests can check its coverage corner by corner. */
export const STAR_FIELD = {
  visible: FIELD_STARS,
  total: FIELD_STARS + MARGIN_STARS,
  xMin: FIELD_X_MIN,
  xMax: FIELD_X_MAX,
  yMin: FIELD_Y_MIN,
} as const;

/** Quietest and loudest gap between shooting stars, milliseconds. */
const STREAK_GAP_MS = 8_000;
const STREAK_JITTER_MS = 12_000;
/** How long one streak takes to cross its patch of sky. */
const STREAK_MS = 900;

/** Vertical relief exaggeration, stated in the colophon scale note. */
export const RELIEF_EXAGGERATION = 1.6;

/**
 * The slice of `MediaQueryList` the scene uses. `addEventListener` is optional
 * on purpose: a stub without it is a preference that simply never changes,
 * which is exactly what a test asking for one fixed answer wants.
 */
export interface SceneMediaQuery {
  matches: boolean;
  addEventListener?(
    type: "change",
    listener: (event: { matches: boolean }) => void,
  ): void;
}

export interface SceneOptions {
  profile: HorizonProfile;
  almanac: Almanac;
  observer: ObserverLocation;
  /** Receives the honest-scale sentence for the colophon. */
  scaleNote?: (text: string) => void;
  /** Injectable for tests; defaults to the window's matchMedia when present. */
  matchMedia?: (query: string) => SceneMediaQuery;
  /** Injectable viewport for tests; defaults to the window's inner size. */
  viewport?: () => { width: number; height: number };
}

export interface SceneView {
  /** Fixed background layers + the SVG scene, in stacking order. */
  layers: readonly HTMLElement[];
  svg: SVGSVGElement;
  /**
   * True while prefers-reduced-motion matches. Live, not a construction
   * snapshot: an OS-level switch reaches the open page (R8).
   */
  readonly reducedMotion: boolean;
  /**
   * Subscribes to the reduced-motion preference. The listener is called once
   * with the current state on subscription, then on every change — so a
   * caller renders from it alone and never has to read the state twice.
   */
  onReducedMotionChange(listener: (reduced: boolean) => void): void;
  /** Renders the given almanac date (YYYY-MM-DD, must be within the span). */
  setDate(date: string): void;
  /** Moves the light: minutes relative to the published crossing (clamped). */
  setLightT(t: number): void;
  getLightT(): number;
  /**
   * Paints the morning's forecast, or clears it. An outlook carrying no
   * layers is identical to no outlook at all (KTD7) — the scene never invents
   * weather. Set during the entrance, it is held and applied at rest (R10).
   */
  setWeather(outlook: MorningOutlook | null): void;
  /** The selected date currently rendered. */
  getDate(): string;
  /** Whether the selected morning has a published ridge crossing. */
  hasCrossing(): boolean;
  /**
   * The light rail's range for the selected morning (R7, KTD8). The floor is
   * derived per date; the ceiling is fixed.
   */
  getLightBounds(): { min: number; max: number };
  /** The sun altitude the current frame is painted from, degrees. */
  getSunAltitude(): number;
  /** The current view mapping (for tests): degrees in frame and its center. */
  getView(): { spanDeg: number; centerAz: number };
  /**
   * Measures the ridge line's viewport position and pads the given land
   * element down to meet it. Call on resize and after fonts load.
   */
  measure(land: HTMLElement): void;
  /** Redraws at the current state (viewport-sized). */
  draw(): void;
  /** Plays the entrance: the light comes up to its rest position. */
  boot(onFrame: () => void): void;
}

interface SunModel {
  /** Sun center az/alt `t` minutes from the published crossing. */
  at(t: number): { az: number; alt: number };
  /**
   * Degrees of altitude the sun gains in the minute after the crossing — a
   * constant of the date, so it is sampled once here rather than by every
   * frame that needs the track's slope.
   */
  altRatePerMin: number;
  hasCrossing: boolean;
  crossingUtc: string | null;
}

interface Star {
  x: number;
  y: number;
  r: number;
  /** Seeded opacity: the field's depth, and the twinkle's ceiling. */
  o: number;
  /** Whether this one breathes (R6) — about a quarter of the VISIBLE field. */
  twinkle: boolean;
  /** Seconds per breath, and where in that breath the star starts. */
  period: number;
  delay: number;
}

/** Deterministic star field in normalised coordinates; resize is free. */
function starField(): Star[] {
  const rnd = lcg(20260923);
  // Every star draws the same number of values from the stream whether it
  // twinkles or not, so a star's seeded position and depth never depend on
  // whether it twinkles.
  const star = (x: number, y: number): Star => {
    const seeded = { x, y, r: 0.35 + rnd() ** 2.4 * 1.15, o: 0.2 + rnd() * 0.8 };
    // A quarter of what the frame HOLDS, not a quarter of what the stream
    // seeds: the margin outnumbers the visible field four to one, so an
    // undivided quarter would hand the compositor ~339 animated groups to
    // keep alive for a sky that only ever shows a fraction of them.
    const twinkle = rnd() < 0.25 * (FIELD_STARS / (FIELD_STARS + MARGIN_STARS));
    const period = 4 + rnd() * 4;
    // A negative delay starts each star mid-breath: the field is already
    // alive on the first frame instead of pulsing in unison from it.
    return { ...seeded, twinkle, period, delay: -rnd() * period };
  };

  const field = Array.from({ length: FIELD_STARS }, () =>
    star(rnd(), rnd() ** 1.5),
  );
  /* R12: the sky the turn sweeps in from. These come off the END of the same
     stream, so not one value the visible 260 drew has moved — and they are
     laid out flat rather than pulled toward the zenith, because once the field
     has turned there is no zenith left for that bias to mean anything. */
  for (let i = 0; i < MARGIN_STARS; i += 1) {
    let x = 0;
    let y = 0;
    do {
      x = FIELD_X_MIN + rnd() * (FIELD_X_MAX - FIELD_X_MIN);
      y = FIELD_Y_MIN + rnd() * (1 - FIELD_Y_MIN);
    } while (x >= 0 && x <= 1 && y >= 0);
    field.push(star(x, y));
  }
  return field;
}

export function createScene(options: SceneOptions): SceneView {
  const { profile, almanac, observer } = options;
  const notch = almanac.notch;

  const viewport =
    options.viewport ??
    (() => ({ width: window.innerWidth, height: window.innerHeight }));

  const queryMedia =
    options.matchMedia ??
    (typeof matchMedia === "function" ? matchMedia : undefined);
  const motionQuery = queryMedia?.("(prefers-reduced-motion: reduce)");
  /* R8: read at use time, never captured. The preference can flip under a
     page that is already open, and every consumer below — stillness, the
     streak scheduler, the frame ease, the entrance — has to follow it. */
  let reducedMotion = motionQuery?.matches ?? false;
  const reducedMotionListeners: ((reduced: boolean) => void)[] = [];

  /* ---------------------------------------------------------------- */
  /* DOM                                                               */
  /* ---------------------------------------------------------------- */

  const sky = document.createElement("div");
  sky.className = "sky";
  sky.setAttribute("aria-hidden", "true");

  /* The cloud decks (KTD3): fixed layers between the sky gradient and the
     blooms, so the light is whatever the cover leaves of it and the terrain
     in the SVG above still occludes everything below the ridge. Each band is
     confined to its own disjoint slot — the contrast guard checks one band at
     a time and depends on no pixel carrying two of them. */
  const clouds = document.createElement("div");
  clouds.className = "clouds";
  clouds.setAttribute("aria-hidden", "true");

  const PUFFS = cloudPuffs();
  const cloudDecks = CLOUD_BAND_IDS.map((id) => {
    const slot = CLOUD_BAND_SLOTS[id];
    const field = PUFFS[id];
    const band = document.createElement("div");
    band.className = `cloud-band cloud-band--${id}`;
    band.style.setProperty("--cb-top", slot.top.toFixed(4));
    band.style.setProperty("--cb-span", (slot.bottom - slot.top).toFixed(4));
    // The field's own drift rates set the deck's: a band that happens to be
    // made of fast puffs is a fast band, and no two bands come out alike.
    const rate = field.reduce((sum, puff) => sum + puff.drift, 0) / field.length;
    band.style.setProperty("--cb-dur", `${(CLOUD_DRIFT_SECONDS[id] / rate).toFixed(1)}s`);

    const drift = document.createElement("div");
    drift.className = "cloud-drift";
    // Two copies of one field, a viewport width apart, inside a container
    // twice as wide that travels exactly that width per cycle: the loop
    // closes on itself, so a deck can drift forever without a seam.
    const puffs = [0, 1].flatMap((copy) =>
      field.map((puff) => {
        const node = document.createElement("div");
        node.className = "cloud-puff";
        node.style.setProperty("--cp-x", puff.x.toFixed(4));
        node.style.setProperty("--cp-y", puff.y.toFixed(4));
        node.style.setProperty("--cp-r", puff.r.toFixed(4));
        node.style.setProperty("--cp-stretch", puff.stretch.toFixed(3));
        node.style.setProperty("--cp-weight", puff.weight.toFixed(3));
        node.style.setProperty("--cp-copy", String(copy));
        node.style.setProperty("--cp-on", "0");
        drift.append(node);
        return node;
      }),
    );
    band.style.setProperty("--cb-sheet", "0");
    band.append(drift);
    clouds.append(band);
    return { id, band, puffs, total: field.length };
  });

  const bloom = document.createElement("div");
  bloom.className = "bloom";
  bloom.setAttribute("aria-hidden", "true");
  const bloomCore = document.createElement("div");
  bloomCore.className = "bloom bloom--core";
  bloomCore.setAttribute("aria-hidden", "true");

  const svg = svgElement("svg", "scene");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Loading the eastern horizon.");

  const defs = svgElement("defs");
  const rimGrad = svgElement("linearGradient");
  rimGrad.id = "rim-grad";
  rimGrad.setAttribute("gradientUnits", "userSpaceOnUse");
  for (const [offset, opacity] of [
    ["0", "0"],
    ["0.5", "1"],
    ["1", "0"],
  ] as const) {
    const stop = svgElement("stop");
    stop.setAttribute("offset", offset);
    stop.setAttribute("stop-color", offset === "0.5" ? "#ffe6bd" : "#ffd9a0");
    stop.setAttribute("stop-opacity", opacity);
    rimGrad.append(stop);
  }
  const sunGrad = svgElement("radialGradient");
  sunGrad.id = "sun-grad";
  for (const [offset, color] of [
    ["0", "#fff3d8"],
    ["0.55", "#ffc06a"],
    ["1", "#ff9a3c"],
  ] as const) {
    const stop = svgElement("stop");
    stop.setAttribute("offset", offset);
    stop.setAttribute("stop-color", color);
    sunGrad.append(stop);
  }
  const hazeBlur = svgElement("filter");
  hazeBlur.id = "haze-blur";
  hazeBlur.setAttribute("x", "-25%");
  hazeBlur.setAttribute("y", "-120%");
  hazeBlur.setAttribute("width", "150%");
  hazeBlur.setAttribute("height", "340%");
  const hazeGaussian = document.createElementNS(SVG_NS, "feGaussianBlur");
  hazeGaussian.setAttribute("stdDeviation", "16");
  hazeBlur.append(hazeGaussian);
  const rimBlur = svgElement("filter");
  rimBlur.id = "rim-blur";
  rimBlur.setAttribute("x", "-25%");
  rimBlur.setAttribute("y", "-400%");
  rimBlur.setAttribute("width", "150%");
  rimBlur.setAttribute("height", "900%");
  const rimGaussian = document.createElementNS(SVG_NS, "feGaussianBlur");
  rimGaussian.setAttribute("stdDeviation", "7");
  rimBlur.append(rimGaussian);
  const clip = document.createElementNS(SVG_NS, "clipPath");
  clip.id = "below-ridge";
  const clipUse = svgElement("use");
  clipUse.setAttribute("href", "#terrain-shape");
  clip.append(clipUse);
  // The murk gradient (R1): the weather's veil over the ridge, the sky's own
  // horizon color, full at the crest and gone partway down the face — the far
  // range vanishes into cover while the foreground keeps the land's ground.
  const murkGrad = document.createElementNS(SVG_NS, "linearGradient");
  murkGrad.id = "murk-grad";
  murkGrad.setAttribute("gradientUnits", "userSpaceOnUse");
  murkGrad.setAttribute("x1", "0");
  murkGrad.setAttribute("x2", "0");
  const murkTop = document.createElementNS(SVG_NS, "stop");
  murkTop.setAttribute("offset", "0");
  murkTop.setAttribute("stop-opacity", "1");
  const murkBottom = document.createElementNS(SVG_NS, "stop");
  murkBottom.setAttribute("offset", "1");
  murkBottom.setAttribute("stop-opacity", "0");
  murkGrad.append(murkTop, murkBottom);
  defs.append(rimGrad, sunGrad, hazeBlur, rimBlur, clip, murkGrad);

  const stars = svgElement("g", "stars");
  stars.setAttribute("aria-hidden", "true");
  const trackFull = svgElement("path", "sun-track");
  trackFull.setAttribute("fill", "none");
  const sunDisc = svgElement("circle", "sun-disc");
  sunDisc.setAttribute("fill", "url(#sun-grad)");
  const haze = svgElement("path", "ridge-haze");
  haze.setAttribute("filter", "url(#haze-blur)");
  const terrainShape = svgElement("path", "terrain");
  terrainShape.id = "terrain-shape";
  const rimSoft = svgElement("path", "ridge-rim ridge-rim--soft");
  rimSoft.setAttribute("fill", "none");
  rimSoft.setAttribute("stroke", "url(#rim-grad)");
  rimSoft.setAttribute("filter", "url(#rim-blur)");
  rimSoft.setAttribute("stroke-width", "7");
  const rimSharp = svgElement("path", "ridge-rim ridge-rim--sharp");
  rimSharp.setAttribute("fill", "none");
  rimSharp.setAttribute("stroke", "url(#rim-grad)");
  rimSharp.setAttribute("stroke-width", "1.4");
  const trackBelow = svgElement("path", "sun-track--below-ridge");
  trackBelow.setAttribute("fill", "none");
  trackBelow.setAttribute("clip-path", "url(#below-ridge)");
  const notchMark = svgElement("line", "notch-mark");
  // Above the terrain and its rim (they are what it hides), below the dashed
  // track and the notch mark — the instrument's annotations stay legible even
  // when the weather has taken the mountain.
  const murkShape = svgElement("path", "ridge-murk");
  murkShape.setAttribute("fill", "url(#murk-grad)");
  murkShape.setAttribute("opacity", "0");

  svg.append(
    defs,
    stars,
    trackFull,
    sunDisc,
    haze,
    terrainShape,
    rimSoft,
    rimSharp,
    murkShape,
    trackBelow,
    notchMark,
  );

  /* R6: the twinkle rides on a wrapping group, never on the circle. The
     seeded opacity is a presentation attribute, which loses the cascade to
     any author rule — animating the circle's own opacity would erase the
     field's depth and leave the whole field at one brightness. A group
     opacity by it keeps every star as near or as far as the seed made it.
     Positions are addressed through this array rather than stars.children,
     which the wrappers and the shooting stars both perturb. */
  const STARS = starField();
  const starNodes = STARS.map((s) => {
    const circle = svgElement("circle", "star");
    circle.setAttribute("r", s.r.toFixed(2));
    circle.setAttribute("opacity", s.o.toFixed(2));
    if (!s.twinkle) {
      stars.append(circle);
      return circle;
    }
    const group = svgElement("g", "star-tw");
    group.style.setProperty("--tw-dur", `${s.period.toFixed(2)}s`);
    group.style.setProperty("--tw-delay", `${s.delay.toFixed(2)}s`);
    group.append(circle);
    stars.append(group);
    return circle;
  });

  /* ---------------------------------------------------------------- */
  /* Geometry                                                          */
  /* ---------------------------------------------------------------- */

  const azMin = profile.azimuthStart;
  const azMax =
    profile.azimuthStart + profile.azimuthStep * (profile.elevations.length - 1);

  const ridgeElevation = (az: number): number =>
    horizonElevationAt(profile, Math.min(azMax, Math.max(azMin, az)));

  /**
   * KTD5: anchor at the almanac's crossing (upper limb tangent to the ridge
   * at the published azimuth); path shape from real astronomy, applied as
   * deltas from the published instant. At t = 0 the deltas are zero, so the
   * model still agrees with the published crossing exactly; away from it the
   * path curves the way the sky actually does, which is what makes an hour of
   * rail honest instead of a straight line extrapolated from ten minutes.
   */
  function sunModelFor(date: string): SunModel {
    const day = almanacDay(almanac, date);
    if (!day) throw new Error(`date ${date} is outside the almanac span`);
    if (day.crossingUtc === null || day.crossingAzimuthDeg === null) {
      return {
        hasCrossing: false,
        crossingUtc: null,
        // A frozen sun: it gains nothing, and nothing reads the rate anyway.
        altRatePerMin: 0,
        at: () => ({ az: notch.azimuthCenter, alt: PAINTED_FLOOR_ALT }),
      };
    }
    const crossing = new Date(day.crossingUtc);
    const p0 = sunPosition(crossing, observer);
    const az0 = day.crossingAzimuthDeg;
    const alt0 = ridgeElevation(az0) - SUN_DIAMETER_DEG / 2;
    const at = (t: number): { az: number; alt: number } => {
      if (t === 0) return { az: az0, alt: alt0 };
      const p = sunPosition(new Date(crossing.getTime() + t * 60_000), observer);
      return {
        az: az0 + (p.azimuthDeg - p0.azimuthDeg),
        alt: alt0 + (p.altitudeDeg - p0.altitudeDeg),
      };
    };
    return {
      hasCrossing: true,
      crossingUtc: day.crossingUtc,
      at,
      altRatePerMin: at(1).alt - at(0).alt,
    };
  }

  /**
   * How far back the rail reaches on this morning (R7, KTD8): the deepest
   * minute offset that has the stars fully out and is still inside the
   * palette's painted domain. A fixed bound cannot do both — the sun sinks at
   * its own rate on every date, and a minute too far paints the same frozen
   * frame as every minute after it.
   */
  function lightFloorFor(model: SunModel): number {
    if (!model.hasCrossing) return LIGHT_T_MIN;
    const alt0 = model.at(0).alt;
    const perMinute = (model.at(10).alt - alt0) / 10;
    if (perMinute <= 0) return LIGHT_T_MIN;
    // The rate is not constant over an hour, so the straight-line estimate is
    // only a starting point; the two walks settle it against real altitudes.
    let t = Math.max(
      -FLOOR_SEARCH_LIMIT,
      Math.round((STAR_SATURATION_ALT - alt0) / perMinute),
    );
    for (
      let step = 0;
      step < FLOOR_SEARCH_LIMIT && t > -FLOOR_SEARCH_LIMIT;
      step += 1
    ) {
      if (model.at(t).alt <= STAR_SATURATION_ALT) break;
      t -= 1;
    }
    for (let step = 0; step < FLOOR_SEARCH_LIMIT && t < 0; step += 1) {
      if (model.at(t).alt >= PAINTED_FLOOR_ALT) break;
      t += 1;
    }
    return Math.min(0, t);
  }

  /* ---------------------------------------------------------------- */
  /* State                                                             */
  /* ---------------------------------------------------------------- */

  let currentDate = almanac.startDate;
  let model: SunModel = sunModelFor(currentDate);
  let lightFloor = lightFloorFor(model);
  let lightT = REST_LIGHT_T;
  let span = 0;
  let viewCenter = notch.azimuthCenter;
  let ridgeY = 0;
  /** The altitude the last frame was painted from (R7's testable claim). */
  let sunAltitude = PAINTED_FLOOR_ALT;
  /** The frame the star positions were last written for; they answer to it alone. */
  let starFrame = { width: 0, skyHeight: 0 };
  /** The turn the field is under (R12), which a streak has to be placed inside. */
  let starTurn = { angle: 0, x: 0, y: 0 };

  /** The morning's cloud layers, or null for "no live forecast" (R3). */
  let weather: CloudSample | null = null;
  /** Weather that arrived mid-entrance, waiting for the light to rest (R10). */
  let heldWeather: { sample: CloudSample | null } | null = null;
  let entering = false;
  /** The tint each band was last written with, so a still light writes nothing. */
  const lastTint: Partial<Record<CloudBandId, string>> = {};
  /** The star field's opacity this frame; the CSS default until the first draw. */
  let starOpacity = 1;

  /**
   * How much of each deck is drawn. Coverage is the forecast's alone, so this
   * changes only when the weather does — the light moving re-tints the puffs
   * (draw) but never adds or removes one.
   */
  function applyCloudCoverage(): void {
    const cover = weather ? cloudCoverage(weather) : null;
    // No forecast means no puffs to move: without this the empty decks keep
    // an infinite transform animation (and its will-change layer) alive on
    // the astronomy-only view, where nothing is drawn to see it.
    clouds.classList.toggle("clouds--live", weather !== null);
    for (const deck of cloudDecks) {
      const visible = cover ? visiblePuffCount(cover[deck.id], deck.total) : 0;
      deck.puffs.forEach((puff, index) => {
        puff.style.setProperty("--cp-on", index % deck.total < visible ? "1" : "0");
      });
      // Past scattered cover the deck closes into a continuous sheet — ten
      // puffs cannot say "overcast"; an edge-to-edge wash under the same
      // alpha cap can.
      deck.band.style.setProperty(
        "--cb-sheet",
        (cover ? sheetOpacity(cover[deck.id]) : 0).toFixed(3),
      );
    }
  }

  function crossingAz(): number {
    return model.at(0).az;
  }

  function targetSpan(): number {
    const { width } = viewport();
    const off = Math.abs(crossingAz() - notch.azimuthCenter);
    const narrow = width < 760;
    return Math.min(
      narrow ? 38 : 58,
      Math.max(narrow ? 7 : 15, off * 2 + (narrow ? 6 : 13)),
    );
  }

  function targetCenter(): number {
    return (crossingAz() + notch.azimuthCenter) / 2;
  }

  span = targetSpan();
  viewCenter = targetCenter();

  /* ---------------------------------------------------------------- */
  /* Measure: the ridge line is the seam between sky and instrument    */
  /* ---------------------------------------------------------------- */

  function measure(land: HTMLElement): void {
    const { width, height } = viewport();
    ridgeY = Math.round(height * (width >= 900 ? 0.53 : 0.58));
    const current = parseFloat(land.style.marginTop) || 0;
    // Measure from a zeroed margin so the offset never compounds.
    land.style.marginTop = "0px";
    const docTop = land.getBoundingClientRect().top + (window.scrollY || 0);
    const want = Math.min(height, Math.max(0, Math.round(ridgeY + 30 - docTop)));
    land.style.marginTop = `${Math.abs(want - current) > 1 ? want : current}px`;
  }

  /* ---------------------------------------------------------------- */
  /* Draw                                                              */
  /* ---------------------------------------------------------------- */

  const rootStyle = (): CSSStyleDeclaration => document.documentElement.style;

  /**
   * Where the star field turns, and by how much (R12).
   *
   * The pole's own projection is exact and useless as a pivot: at a telephoto
   * span it lands tens of thousands of pixels off the frame, and a turn about
   * a point that far is almost pure translation — the field would slide clean
   * off the sky long before the rail reached the floor. So the DIRECTION is
   * kept exactly true, and only the distance is brought in: as far out as the
   * seeded margins can carry, and no further. What that buys is an arc with a
   * believable curve to it, still opening off the upper left, still turning at
   * the sidereal rate, on a field that never runs out of stars.
   */
  function fieldTurn(
    width: number,
    height: number,
    skyHeight: number,
    poleX: number,
    poleY: number,
  ): { angle: number; x: number; y: number } {
    const cx = width / 2;
    const cy = height / 2;
    const angle = -SIDEREAL_DEG_PER_MIN * lightT;
    const dx = poleX - cx;
    const dy = poleY - cy;
    const away = Math.hypot(dx, dy);
    if (away < 1) return { angle, x: cx, y: cy };
    const ux = dx / away;
    const uy = dy / away;

    /* Winding the turn back off a corner of the frame says where in the field
       that corner is drawing its stars from, and — this is what makes the
       clamp solvable rather than guessed — that point travels in a straight
       line as the pivot slides out along its own direction. So every corner,
       at every offset the rail reaches, is one pair of linear bounds on how
       far out the pivot may sit, and the answer is just the tightest of them.
       Both ends bind: too close and the field swings its own bottom edge up
       into frame, too far and the turn drags the margins off the top right. */
    let nearest = 0;
    let furthest = away;
    const bound = (at: number, slide: number, low: number, high: number): void => {
      if (Math.abs(slide) < 1e-9) return;
      const toLow = (low - at) / slide;
      const toHigh = (high - at) / slide;
      nearest = Math.max(nearest, Math.min(toLow, toHigh));
      furthest = Math.min(furthest, Math.max(toLow, toHigh));
    };

    for (let sample = 0; sample <= TURN_SAMPLES; sample += 1) {
      // Only the dark half of the rail: past −3.5° the field's opacity is zero
      // and there is no sky left to bare.
      const back =
        (SIDEREAL_DEG_PER_MIN * lightFloor * (1 - sample / TURN_SAMPLES) * Math.PI) /
        180;
      const cos = Math.cos(back);
      const sin = Math.sin(back);
      const slideX = ux - (ux * cos - uy * sin);
      const slideY = uy - (ux * sin + uy * cos);
      for (const [x, y] of [
        [0, 0],
        [width, 0],
        [0, skyHeight],
        [width, skyHeight],
      ] as const) {
        const qx = x - cx;
        const qy = y - cy;
        // Solved to a pixel inside the field, so rounding the transform on the
        // way out to the attribute cannot tip a corner over the edge.
        bound(
          cx + qx * cos - qy * sin,
          slideX,
          FIELD_X_MIN * width + 1,
          FIELD_X_MAX * width - 1,
        );
        bound(
          cy + qx * sin + qy * cos,
          slideY,
          FIELD_Y_MIN * skyHeight + 1,
          skyHeight - 1,
        );
      }
    }

    const pivot = Math.max(nearest, Math.min(furthest, away));
    return { angle, x: cx + ux * pivot, y: cy + uy * pivot };
  }

  /** A point in the frame, read in the turned field's own coordinates. */
  function intoField(x: number, y: number): { x: number; y: number } {
    const radians = (-starTurn.angle * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const dx = x - starTurn.x;
    const dy = y - starTurn.y;
    return {
      x: starTurn.x + dx * cos - dy * sin,
      y: starTurn.y + dx * sin + dy * cos,
    };
  }

  function draw(): void {
    const { width: w, height: h } = viewport();
    if (ridgeY === 0) ridgeY = Math.round(h * (w >= 900 ? 0.53 : 0.58));
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);

    const pxPerAz = w / span;
    const pxPerAlt = pxPerAz * RELIEF_EXAGGERATION;
    const azLeft = viewCenter - span / 2;
    const X = (az: number): number => (az - azLeft) * pxPerAz;

    // Anchor the vertical mapping on the lowest ridge point in frame, so the
    // deepest notch always clears the instrument below it.
    let lowest = Infinity;
    let highest = -Infinity;
    const step = Math.max(profile.azimuthStep, span / 900);
    for (let az = azLeft; az <= azLeft + span; az += step) {
      const e = ridgeElevation(az);
      if (e < lowest) lowest = e;
      if (e > highest) highest = e;
    }
    const Y = (alt: number): number => ridgeY - (alt - lowest) * pxPerAlt;

    /* --- weather ---------------------------------------------------- */
    // KTD4: the decks take their colour from the stops of THIS frame, so a
    // cloud is never a shade the sky behind it could not be. KTD9: what the
    // sun still gets through reads the raw layers, not the capped obscuration
    // figure, or a half-covered morning would extinguish the sunrise.
    const sun = model.at(lightT);
    const hSun = model.hasCrossing ? sun.alt : PAINTED_FLOOR_ALT;
    sunAltitude = hSun;
    const stops = skyStopsAt(hSun);
    const bands = weather ? cloudBands(weather, stops) : null;
    const sunThrough = weather ? sunTransmittance(weather) : 1;
    const starsThrough = weather ? starTransmittance(weather) : 1;
    for (const id of CLOUD_BAND_IDS) {
      const band = bands?.[id];
      rootStyle().setProperty(`--cloud-${id}-op`, (band?.opacity ?? 0).toFixed(3));
      // A tint only moves when the sky's own stops do, and the light stands
      // still between most frames: skip the write rather than restyle for it.
      if (band && lastTint[id] !== band.tint) {
        rootStyle().setProperty(`--cloud-${id}-tint`, band.tint);
        lastTint[id] = band.tint;
      }
    }

    /* --- terrain --------------------------------------------------- */
    let d = "";
    for (let az = azLeft; az <= azLeft + span + step; az += step) {
      d += `${d ? "L" : "M"}${X(az).toFixed(1)} ${Y(ridgeElevation(az)).toFixed(1)}`;
    }
    const ridgeLine = d;
    // The land closes well below the viewport so a stale height cannot leave
    // a seam at the bottom; the SVG clips the overflow.
    const floor = h + 900;
    terrainShape.setAttribute("d", `${d}L${w} ${floor}L0 ${floor}Z`);
    haze.setAttribute("d", `${d}L${w} ${floor}L0 ${floor}Z`);
    rimSoft.setAttribute("d", ridgeLine);
    rimSharp.setAttribute("d", ridgeLine);

    // The weather's murk over the ridge (R1): heavy cover swallows the far
    // range the way it really does here. The veil wears the low deck's own
    // cool tint — cover carries no warmth (KTD4) — full from the crest down
    // to the ridge line, gone a third of a viewport below it, so the land
    // block underneath keeps its own ground.
    const murk = weather ? ridgeObscuration(weather) : 0;
    murkShape.setAttribute("opacity", murk.toFixed(3));
    if (murk > 0) {
      murkShape.setAttribute("d", `${d}L${w} ${floor}L0 ${floor}Z`);
      // Everything above y1 clamps to the full stop, so the whole crest is
      // veiled; the fade only runs below the ridge line.
      murkGrad.setAttribute("y1", ridgeY.toFixed(1));
      murkGrad.setAttribute("y2", (ridgeY + h * 0.33).toFixed(1));
      const murkColor = bands?.low.tint ?? stops[2] ?? "#171e30";
      murkTop.setAttribute("stop-color", murkColor);
      murkBottom.setAttribute("stop-color", murkColor);
    }

    /* --- the sun and its track ------------------------------------- */
    const sunX = X(sun.az);
    const sunY = Y(sun.alt);
    if (model.hasCrossing) {
      sunDisc.removeAttribute("hidden");
      trackFull.removeAttribute("hidden");
      trackBelow.removeAttribute("hidden");
      sunDisc.setAttribute("cx", sunX.toFixed(1));
      sunDisc.setAttribute("cy", sunY.toFixed(1));
      sunDisc.setAttribute("opacity", sunThrough.toFixed(3));
      sunDisc.setAttribute(
        "r",
        ((SUN_DIAMETER_DEG / 2) * Math.sqrt(pxPerAz * pxPerAlt)).toFixed(1),
      );

      // The track runs from ~150px under the ridge (dashed, read as "behind
      // the mountain") to well up into the sky. The rise path curves, so a
      // straight chord between the ends would leave the disc visibly off the
      // line; the path is sampled from the model itself, anchored so one
      // vertex lands exactly on lightT — the same point the disc is drawn at.
      const rest = model.at(0);
      const tLow = Math.max(
        lightFloor + 1,
        (lowest - 150 / pxPerAlt - rest.alt) / model.altRatePerMin,
      );
      const TRACK_STEP = 6;
      const t0 = Math.min(tLow, lightT);
      const ts: number[] = [];
      for (let t = lightT; t > t0; t -= TRACK_STEP) ts.push(t);
      ts.push(t0);
      ts.reverse();
      for (let t = lightT + TRACK_STEP; t < lightT + 52; t += TRACK_STEP) {
        ts.push(t);
      }
      ts.push(lightT + 52);
      let track = "";
      for (const t of ts) {
        const p = t === lightT ? sun : model.at(t);
        track += `${track ? "L" : "M"}${X(p.az).toFixed(1)} ${Y(p.alt).toFixed(1)}`;
      }
      trackFull.setAttribute("d", track);
      trackBelow.setAttribute("d", track);
    } else {
      sunDisc.setAttribute("hidden", "hidden");
      trackFull.setAttribute("hidden", "hidden");
      trackBelow.setAttribute("hidden", "hidden");
    }

    /* --- the notch's bearing mark ----------------------------------- */
    const markX = X(notch.azimuthCenter);
    notchMark.setAttribute("x1", markX.toFixed(1));
    notchMark.setAttribute("x2", markX.toFixed(1));
    notchMark.setAttribute("y1", Math.max(0, Y(highest + 0.55)).toFixed(1));
    notchMark.setAttribute("y2", Y(ridgeElevation(notch.azimuthCenter)).toFixed(1));

    /* --- light ------------------------------------------------------ */
    // R2: every source of light in the frame is multiplied by what the cover
    // lets through — that attenuation, not the puffs, is what makes overcast
    // read as overcast.
    for (let k = 0; k < 5; k += 1) {
      rootStyle().setProperty(`--s${k}`, stops[k] ?? "#04060e");
    }
    const bl = bloomAt(hSun);
    rootStyle().setProperty("--bloom-a", bl.wide);
    rootStyle().setProperty("--bloom-b", bl.core);
    rootStyle().setProperty("--bloom-op", sunThrough.toFixed(3));
    rootStyle().setProperty(
      "--bloom-core-op",
      (bl.coreOpacity * sunThrough).toFixed(3),
    );
    rootStyle().setProperty("--sun-x", `${((sunX / w) * 100).toFixed(2)}%`);
    rootStyle().setProperty("--ridge-y", `${ridgeY.toFixed(0)}px`);
    starOpacity = (1 - smoothstep(STAR_SATURATION_ALT, -3.5, hSun)) * starsThrough;
    rootStyle().setProperty("--star-op", starOpacity.toFixed(3));
    // R10: a field at zero opacity is not a field. Marking it out switches the
    // twinkle off outright, so the browser animates nothing the eye could see.
    stars.classList.toggle("stars--out", starOpacity === 0);

    // The rim: brightest where the sun is about to break, and only there.
    const rimW = Math.max(80, span * pxPerAz * 0.14);
    rimGrad.setAttribute("x1", (sunX - rimW).toFixed(1));
    rimGrad.setAttribute("x2", (sunX + rimW).toFixed(1));
    rimGrad.setAttribute("y1", "0");
    rimGrad.setAttribute("y2", "0");
    const rim =
      smoothstep(-4.5, -0.15, hSun) *
      (1 - smoothstep(0.6, 3.2, hSun)) *
      sunThrough;
    rimSoft.setAttribute("opacity", (rim * 0.6).toFixed(3));
    rimSharp.setAttribute("opacity", (rim * 0.5).toFixed(3));

    // Terrain and its distance haze take their cast from the sky.
    const terrainColor = terrainColorAt(hSun);
    terrainShape.setAttribute("fill", terrainColor);
    rootStyle().setProperty("--land-bg", terrainColor);
    haze.setAttribute("fill", stops[4] ?? "#171e30");
    haze.setAttribute(
      "opacity",
      ((0.13 + 0.17 * smoothstep(-6, 1.5, hSun)) * sunThrough).toFixed(3),
    );
    haze.setAttribute("transform", "translate(0 -7)");

    /* --- stars ------------------------------------------------------ */
    // R12: the sky turns with the light. The north celestial pole projects
    // through the same X and Y as everything else in frame — due north, at the
    // observer's own latitude — and on this east-facing view that lands well
    // off the upper left corner. One rotation on the group about it is the
    // whole effect: a scrub reads as the sky turning rather than the stars
    // sliding, and the streaks and the field's dawn fade both come along.
    const skyHeight = ridgeY * 0.94;
    if (w !== starFrame.width || skyHeight !== starFrame.skyHeight) {
      // Positions answer to the frame alone, so they are written once a size
      // and then left alone: moving the light only ever changes the turn.
      starFrame = { width: w, skyHeight };
      for (let i = 0; i < STARS.length; i += 1) {
        const s = STARS[i];
        const node = starNodes[i];
        if (!s || !node) continue;
        node.setAttribute("cx", (s.x * w).toFixed(1));
        node.setAttribute("cy", (s.y * skyHeight).toFixed(1));
      }
    }
    starTurn = fieldTurn(w, h, skyHeight, X(0), Y(observer.latitude));
    stars.setAttribute(
      "transform",
      `rotate(${starTurn.angle.toFixed(3)} ${starTurn.x.toFixed(1)} ${starTurn.y.toFixed(1)})`,
    );

    /* --- honest labels ---------------------------------------------- */
    options.scaleNote?.(
      `The ridge, the scores and the crossing times are computed from open ` +
        `data; the sky is painted. This view spans ${span.toFixed(1)}° of ` +
        `azimuth, vertical relief exaggerated ${RELIEF_EXAGGERATION.toFixed(1)}× — ` +
        `the whole ridge rises only about 1° from 46 km away. Clouds are drawn ` +
        `from the live forecast when one exists; with no forecast, no weather ` +
        `is drawn at all.`,
    );

    const t = Math.round(lightT);
    svg.setAttribute(
      "aria-label",
      model.hasCrossing && model.crossingUtc !== null
        ? `The eastern ridge from Goat Hill on ${formatCalendarDate(currentDate)}, ` +
            `with the sun ${
              t === 0
                ? "reaching the ridge line"
                : `${Math.abs(t)} minutes ${t < 0 ? "below" : "above"} it`
            } — published crossing ${formatCrossingTime(model.crossingUtc, almanac.timeZone)}.`
        : `The eastern ridge from Goat Hill on ${formatCalendarDate(currentDate)}; ` +
            `no ridge crossing is computed for this morning.`,
    );
  }

  /* ---------------------------------------------------------------- */
  /* Ambient motion: the twinkle, and the occasional shooting star     */
  /* ---------------------------------------------------------------- */

  /* R10: no persistent rAF for any of this. The twinkle is CSS, and a streak
     is one scheduled, self-removing element — nothing runs between them, and
     a hidden tab has no timer pending at all. */

  let nextStreak: ReturnType<typeof setTimeout> | null = null;
  let streakNode: SVGLineElement | null = null;
  let streakSweep: ReturnType<typeof setTimeout> | null = null;

  const pageHidden = (): boolean => document.visibilityState === "hidden";

  /** Whether ambient motion should be running at all right now. */
  const ambientRuns = (): boolean => !reducedMotion && !pageHidden();

  /**
   * Reduced motion's stillness: the animation must not exist (R8: switched
   * off, not sped up — the global clamp would strobe it).
   */
  function applyStillness(): void {
    clouds.classList.toggle("clouds--static", reducedMotion);
    stars.classList.toggle("stars--static", reducedMotion);
  }

  function clearStreak(): void {
    if (streakSweep !== null) {
      clearTimeout(streakSweep);
      streakSweep = null;
    }
    streakNode?.remove();
    streakNode = null;
  }

  function fireStreak(): void {
    if (!ambientRuns()) return;
    clearStreak();
    const { width: w } = viewport();
    const top = (ridgeY > 0 ? ridgeY : viewport().height * 0.55) * 0.9;
    const x = (0.08 + Math.random() * 0.84) * w;
    const y = (0.04 + Math.random() * 0.5) * top;
    const length = (0.08 + Math.random() * 0.07) * w;
    const dx = (Math.random() < 0.5 ? -1 : 1) * length * 0.88;
    const dy = length * 0.48;

    // R12: the streak rides inside the field, so the patch of sky it is meant
    // to cross is picked in the frame and then wound back into the field's own
    // coordinates — otherwise a deep offset would fling it out of the frame
    // altogether, on exactly the mornings the stars are brightest.
    const from = intoField(x, y);
    const line = svgElement("line", "shooting-star");
    line.setAttribute("x1", from.x.toFixed(1));
    line.setAttribute("y1", from.y.toFixed(1));
    line.setAttribute("x2", (from.x + dx).toFixed(1));
    line.setAttribute("y2", (from.y + dy).toFixed(1));
    // Inside g.stars, so a streak fades with the dawn exactly as the field
    // does; invisible until the animation gives it its one pass.
    line.setAttribute("opacity", "0");
    stars.append(line);
    streakNode = line;

    if (typeof line.animate === "function") {
      const travel = (k: number): string =>
        `translate(${(dx * k).toFixed(1)}px, ${(dy * k).toFixed(1)}px)`;
      line
        .animate(
          [
            { opacity: 0, transform: travel(-0.55) },
            { opacity: 0.85, offset: 0.35 },
            { opacity: 0, transform: travel(0.55) },
          ],
          { duration: STREAK_MS, easing: "cubic-bezier(0.2, 0.6, 0.4, 1)" },
        )
        .finished.then(
          () => {
            if (streakNode === line) clearStreak();
          },
          () => undefined,
        );
    }
    // A throttled animation may never finish, so the promise above can never
    // be the only thing holding the node: this timer always outlives the sweep.
    streakSweep = setTimeout(() => {
      streakSweep = null;
      if (streakNode === line) clearStreak();
    }, STREAK_MS + 200);
  }

  function scheduleStreak(): void {
    if (nextStreak !== null || !ambientRuns()) return;
    nextStreak = setTimeout(
      () => {
        nextStreak = null;
        // A streak inside a faded-out field is work nobody can see. The chain
        // keeps its cadence regardless, so they resume when the field does.
        if (starOpacity > 0) fireStreak();
        scheduleStreak();
      },
      STREAK_GAP_MS + Math.random() * STREAK_JITTER_MS,
    );
  }

  function suspendStreaks(): void {
    if (nextStreak !== null) {
      clearTimeout(nextStreak);
      nextStreak = null;
    }
    clearStreak();
  }

  /**
   * The preference changed while the page was open (R8). Ambient motion stops
   * or resumes on the spot, with no reload.
   */
  function setReducedMotion(reduced: boolean): void {
    if (reduced === reducedMotion) return;
    reducedMotion = reduced;
    applyStillness();
    if (ambientRuns()) scheduleStreak();
    else suspendStreaks();
    for (const listener of reducedMotionListeners) listener(reduced);
  }

  applyStillness();
  motionQuery?.addEventListener?.("change", (event) => {
    setReducedMotion(event.matches);
  });
  document.addEventListener("visibilitychange", () => {
    if (pageHidden()) suspendStreaks();
    else scheduleStreak();
  });
  scheduleStreak();

  /* ---------------------------------------------------------------- */
  /* Breathing frame                                                   */
  /* ---------------------------------------------------------------- */

  let pending = false;
  function schedule(): void {
    if (pending) return;
    pending = true;
    const raf =
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame
        : (fn: FrameRequestCallback): number => (fn(0), 0);
    raf(() => {
      pending = false;
      const ease = reducedMotion ? 1 : 0.28;
      span += (targetSpan() - span) * ease;
      viewCenter += (targetCenter() - viewCenter) * ease;
      draw();
      if (Math.abs(targetSpan() - span) > 0.02) schedule();
    });
  }

  /* ---------------------------------------------------------------- */
  /* API                                                               */
  /* ---------------------------------------------------------------- */

  return {
    layers: [sky, clouds, bloom, bloomCore, svg as unknown as HTMLElement],
    svg,
    get reducedMotion(): boolean {
      return reducedMotion;
    },
    onReducedMotionChange(listener: (reduced: boolean) => void): void {
      reducedMotionListeners.push(listener);
      listener(reducedMotion);
    },
    setDate(date: string): void {
      // The model and the floor are the date's alone; re-deriving them for the
      // date already selected costs a floor search and answers the same.
      if (date !== currentDate) {
        currentDate = date;
        model = sunModelFor(date);
        lightFloor = lightFloorFor(model);
      }
      // A morning that does not reach as far back as the last one cannot be
      // left holding its predecessor's position.
      lightT = clampLightT(lightT, lightFloor);
      schedule();
    },
    setLightT(t: number): void {
      lightT = clampLightT(t, lightFloor);
      schedule();
    },
    setWeather(outlook: MorningOutlook | null): void {
      // KTD7: an outlook with no layers carries no weather, so it is the same
      // as having none. Never guess what the sky was doing.
      const sample = outlook?.layers ?? null;
      // The same sample twice is the same sky: re-applying it would rewrite
      // every puff and ask for a frame that would paint exactly this one.
      if (!entering && sample === weather) return;
      if (entering) {
        // R10: the entrance is the one authored moment. Clouds do not fade in
        // over it; they are waiting when the light arrives.
        heldWeather = { sample };
        return;
      }
      weather = sample;
      applyCloudCoverage();
      schedule();
    },
    getLightT: () => lightT,
    getDate: () => currentDate,
    hasCrossing: () => model.hasCrossing,
    getLightBounds: () => ({ min: lightFloor, max: LIGHT_T_MAX }),
    getSunAltitude: () => sunAltitude,
    getView: () => ({ spanDeg: span, centerAz: viewCenter }),
    measure,
    draw,
    boot(onFrame: () => void): void {
      /** Ends the entrance: rest position, plus any weather that was waiting. */
      const settle = (): void => {
        lightT = REST_LIGHT_T;
        entering = false;
        if (heldWeather) {
          weather = heldWeather.sample;
          heldWeather = null;
          applyCloudCoverage();
        }
        draw();
        onFrame();
      };

      if (reducedMotion) {
        settle();
        return;
      }
      entering = true;
      // R7: open on the morning's own darkness and HOLD there, so the stars
      // are something the visitor sees rather than something they miss.
      lightT = lightFloor;
      const from = lightT;
      const start = performance.now();
      // Keep the sweep rate the entrance has always had, whatever the floor:
      // a deeper morning takes longer, it does not move faster.
      const DURATION = ((REST_LIGHT_T - from) / ENTRANCE_MIN_PER_SECOND) * 1000;
      const tick = (now: number): void => {
        // R8: the preference can arrive mid-sweep. Land at rest rather than
        // finish an animation the visitor has just asked not to see.
        if (reducedMotion) {
          settle();
          return;
        }
        const p = Math.min(
          1,
          Math.max(0, (now - start - ENTRANCE_DWELL_MS) / DURATION),
        );
        const eased = 1 - 2 ** (-9 * p);
        // The date can change mid-entrance onto a morning that reaches less
        // far back; the sweep has to land inside the new floor, not below it.
        lightT = clampLightT(from + (REST_LIGHT_T - from) * eased, lightFloor);
        draw();
        onFrame();
        if (p < 1) requestAnimationFrame(tick);
        else settle();
      };
      requestAnimationFrame(tick);
    },
  };
}
