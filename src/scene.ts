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
 * t = 0); the client-side astronomy supplies only the SLOPE of the rise path
 * that the light rail sweeps along.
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
  cloudPuffs,
  starTransmittance,
  sunTransmittance,
  visiblePuffCount,
  type CloudBandId,
} from "./lib/cloud-sky.ts";
import { horizonElevationAt, type HorizonProfile } from "./lib/horizon.ts";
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

/** The light rail's bounds, minutes relative to the published crossing. */
export const LIGHT_T_MIN = -45;
export const LIGHT_T_MAX = 15;

/** Vertical relief exaggeration, stated in the colophon scale note. */
export const RELIEF_EXAGGERATION = 1.6;

export interface SceneOptions {
  profile: HorizonProfile;
  almanac: Almanac;
  observer: ObserverLocation;
  /** Receives the honest-scale sentence for the colophon. */
  scaleNote?: (text: string) => void;
  /** Injectable for tests; defaults to the window's matchMedia when present. */
  matchMedia?: (query: string) => { matches: boolean };
  /** Injectable viewport for tests; defaults to the window's inner size. */
  viewport?: () => { width: number; height: number };
}

export interface SceneView {
  /** Fixed background layers + the SVG scene, in stacking order. */
  layers: readonly HTMLElement[];
  svg: SVGSVGElement;
  /** True when prefers-reduced-motion matched at construction. */
  reducedMotion: boolean;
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
  hasCrossing: boolean;
  crossingUtc: string | null;
}

/** Deterministic star field in normalised coordinates; resize is free. */
function starField(): { x: number; y: number; r: number; o: number }[] {
  let seed = 20260923;
  const rnd = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: 260 }, () => ({
    x: rnd(),
    y: rnd() ** 1.5,
    r: 0.35 + rnd() ** 2.4 * 1.15,
    o: 0.2 + rnd() * 0.8,
  }));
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
  const reducedMotion =
    queryMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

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
  if (reducedMotion) clouds.classList.add("clouds--static");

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
    band.append(drift);
    clouds.append(band);
    return { id, element: band, puffs, total: field.length };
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
  defs.append(rimGrad, sunGrad, hazeBlur, rimBlur, clip);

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

  svg.append(
    defs,
    stars,
    trackFull,
    sunDisc,
    haze,
    terrainShape,
    rimSoft,
    rimSharp,
    trackBelow,
    notchMark,
  );

  const STARS = starField();
  for (const s of STARS) {
    const c = svgElement("circle", "star");
    c.setAttribute("r", s.r.toFixed(2));
    c.setAttribute("opacity", s.o.toFixed(2));
    stars.append(c);
  }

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
   * at the published azimuth); slope from real astronomy sampled around the
   * published instant.
   */
  function sunModelFor(date: string): SunModel {
    const day = almanacDay(almanac, date);
    if (!day) throw new Error(`date ${date} is outside the almanac span`);
    if (day.crossingUtc === null || day.crossingAzimuthDeg === null) {
      return {
        hasCrossing: false,
        crossingUtc: null,
        at: () => ({ az: notch.azimuthCenter, alt: -12 }),
      };
    }
    const crossing = new Date(day.crossingUtc);
    const p0 = sunPosition(crossing, observer);
    const p1 = sunPosition(new Date(crossing.getTime() + 10 * 60_000), observer);
    const dAz = (p1.azimuthDeg - p0.azimuthDeg) / 10;
    const dAlt = (p1.altitudeDeg - p0.altitudeDeg) / 10;
    const az0 = day.crossingAzimuthDeg;
    const alt0 = ridgeElevation(az0) - SUN_DIAMETER_DEG / 2;
    return {
      hasCrossing: true,
      crossingUtc: day.crossingUtc,
      at: (t: number) => ({ az: az0 + dAz * t, alt: alt0 + dAlt * t }),
    };
  }

  /* ---------------------------------------------------------------- */
  /* State                                                             */
  /* ---------------------------------------------------------------- */

  let currentDate = almanac.startDate;
  let model: SunModel = sunModelFor(currentDate);
  let lightT = REST_LIGHT_T;
  let span = 0;
  let viewCenter = notch.azimuthCenter;
  let ridgeY = 0;

  /** The morning's cloud layers, or null for "no live forecast" (R3). */
  let weather: CloudSample | null = null;
  /** Weather that arrived mid-entrance, waiting for the light to rest (R10). */
  let heldWeather: { sample: CloudSample | null } | null = null;
  let entering = false;
  /** The stops of the last frame, so coverage can be read between frames. */
  let lastStops: readonly string[] = skyStopsAt(-12);

  /**
   * How much of each deck is drawn. Coverage is the forecast's alone, so this
   * changes only when the weather does — the light moving re-tints the puffs
   * (draw) but never adds or removes one.
   */
  function applyCloudCoverage(): void {
    const bands = weather ? cloudBands(weather, lastStops) : null;
    for (const deck of cloudDecks) {
      const visible = bands
        ? visiblePuffCount(bands[deck.id].coverage, deck.total)
        : 0;
      deck.puffs.forEach((puff, index) => {
        puff.style.setProperty("--cp-on", index % deck.total < visible ? "1" : "0");
      });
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
    const hSun = model.hasCrossing ? sun.alt : -12;
    const stops = skyStopsAt(hSun);
    lastStops = stops;
    const bands = weather ? cloudBands(weather, stops) : null;
    const sunThrough = weather ? sunTransmittance(weather) : 1;
    const starsThrough = weather ? starTransmittance(weather) : 1;
    for (const { id } of cloudDecks) {
      const band = bands?.[id];
      rootStyle().setProperty(`--cloud-${id}-op`, (band?.opacity ?? 0).toFixed(3));
      if (band) rootStyle().setProperty(`--cloud-${id}-tint`, band.tint);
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
      // the mountain") to well up into the sky.
      const rise = model.at(1);
      const rest = model.at(0);
      const dAltPerMin = rise.alt - rest.alt;
      const tLow = Math.max(
        -44,
        (lowest - 150 / pxPerAlt - rest.alt) / dAltPerMin,
      );
      const a = model.at(Math.min(tLow, lightT));
      const b = model.at(lightT + 52);
      const track = `M${X(a.az).toFixed(1)} ${Y(a.alt).toFixed(1)}L${X(b.az).toFixed(1)} ${Y(b.alt).toFixed(1)}`;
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
    rootStyle().setProperty(
      "--star-op",
      ((1 - smoothstep(-11, -3.5, hSun)) * starsThrough).toFixed(3),
    );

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
    const nodes = stars.children;
    for (let i = 0; i < STARS.length; i += 1) {
      const s = STARS[i];
      const node = nodes[i];
      if (!s || !node) continue;
      node.setAttribute("cx", (s.x * w).toFixed(1));
      node.setAttribute("cy", (s.y * ridgeY * 0.94).toFixed(1));
    }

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
    reducedMotion,
    setDate(date: string): void {
      currentDate = date;
      model = sunModelFor(date);
      schedule();
    },
    setLightT(t: number): void {
      lightT = Math.max(LIGHT_T_MIN, Math.min(LIGHT_T_MAX, t));
      schedule();
    },
    setWeather(outlook: MorningOutlook | null): void {
      // KTD7: an outlook with no layers carries no weather, so it is the same
      // as having none. Never guess what the sky was doing.
      const sample = outlook?.layers ?? null;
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
    getView: () => ({ spanDeg: span, centerAz: viewCenter }),
    measure,
    draw,
    boot(onFrame: () => void): void {
      if (reducedMotion) {
        lightT = REST_LIGHT_T;
        draw();
        onFrame();
        return;
      }
      entering = true;
      lightT = LIGHT_T_MIN + 1;
      const from = lightT;
      const start = performance.now();
      const DURATION = 2700;
      const tick = (now: number): void => {
        const p = Math.min(1, (now - start) / DURATION);
        const eased = 1 - 2 ** (-9 * p);
        lightT = from + (REST_LIGHT_T - from) * eased;
        draw();
        onFrame();
        if (p < 1) requestAnimationFrame(tick);
        else {
          lightT = REST_LIGHT_T;
          entering = false;
          if (heldWeather) {
            weather = heldWeather.sample;
            heldWeather = null;
            applyCloudCoverage();
          }
          draw();
          onFrame();
        }
      };
      requestAnimationFrame(tick);
    },
  };
}
