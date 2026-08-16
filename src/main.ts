/**
 * Client entry: mounts the First Light scene, the morning/light rails, and the
 * verdict panel into #app (R2, R6). The horizon profile, the almanac, and the
 * notch selection are all static JSON bundled at build time (KTD4);
 * `scripts/build-almanac.ts` must have run before this bundle builds.
 *
 * Composition: the scene's fixed layers (sky, blooms, the ridge SVG) render
 * behind everything; the page content flows over them, with the land block
 * padded down so the instrument starts exactly at the drawn ridge line.
 */

import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/inter/index.css";
import "./styles.css";

import climatologyJson from "../config/climatology.json";
import notchConfigJson from "../config/notch.json";
import siteJson from "../config/site.json";
import viewpointJson from "../config/viewpoint.json";
import almanacJson from "../data/almanac.json";
import candidatesJson from "../data/candidates.json";
import horizonJson from "../data/horizon.json";
import { upcomingWindow, zonedDateString, type Almanac } from "./lib/almanac.ts";
import type { ObserverLocation } from "./lib/astronomy.ts";
import type { HorizonProfile, NotchCandidate } from "./lib/horizon.ts";
import { createValidationBanner } from "./banner.ts";
import { createLightRail } from "./light-rail.ts";
import { parseNotchConfig, resolveNotch } from "./lib/notch-config.ts";
import { createScene, REST_LIGHT_T } from "./scene.ts";
import { skyOverrideFromSearch } from "./lib/sky-test.ts";
import { createScrubber } from "./scrubber.ts";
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
function todayDate(): string {
  const today = zonedDateString(new Date(), almanac.timeZone);
  if (today < almanac.startDate) return almanac.startDate;
  if (today > almanac.endDate) return almanac.endDate;
  return today;
}

/** The page opens on the peak of the current-or-next window (R7). */
function initialDate(): string {
  return upcomingWindow(almanac, todayDate())?.peakDate ?? todayDate();
}

export function mountApp(root: HTMLElement): void {
  /* --- masthead ----------------------------------------------------- */
  const header = document.createElement("header");
  header.className = "masthead";
  const heading = document.createElement("h1");
  heading.textContent = "Sunrise Through the Notch";
  const tagline = document.createElement("p");
  tagline.className = "place";
  tagline.textContent = "Goat Hill, Kirkland — the V in the Cascades, due east.";
  header.append(heading, tagline);

  // U11 (KTD13): while validated is false, an unvalidated-geometry banner
  // leads the masthead; createValidationBanner returns null once validated.
  const banner = createValidationBanner(notch);
  if (banner) header.append(banner);

  /* --- the verdict, set into the sky -------------------------------- */
  const verdictSection = document.createElement("section");
  verdictSection.className = "verdict";
  const sceneHeadline = document.createElement("h2");
  sceneHeadline.className = "scene-headline";
  sceneHeadline.id = "scene-headline";
  sceneHeadline.textContent = "Reading the morning…";
  // The morning the headline is talking about, set into the sky with it. Large
  // text on purpose: the upper sky only guarantees 3:1 (tests/contrast-tokens).
  const sceneDateline = document.createElement("p");
  sceneDateline.className = "scene-date";
  verdictSection.setAttribute("aria-labelledby", "scene-headline");
  verdictSection.append(sceneHeadline, sceneDateline);

  /* --- the land: everything below the ridge line --------------------- */
  const land = document.createElement("div");
  land.className = "land";

  const particulars = document.createElement("div");
  particulars.className = "particulars";
  const score = document.createElement("p");
  score.className = "p-score";
  const scoreRow = document.createElement("span");
  scoreRow.className = "p-score-row";
  const scoreNumWrap = document.createElement("b");
  scoreNumWrap.className = "p-score-num";
  const scoreNum = document.createElement("span");
  scoreNum.className = "p-score-value";
  scoreNum.textContent = "—";
  const scoreUnit = document.createElement("span");
  scoreUnit.className = "p-score-unit";
  scoreUnit.textContent = "%";
  scoreNumWrap.append(scoreNum, scoreUnit);
  const scoreWord = document.createElement("span");
  scoreWord.className = "p-score-word";
  scoreWord.textContent = "alignment";
  scoreRow.append(scoreNumWrap, scoreWord);
  const meter = document.createElement("span");
  meter.className = "meter";
  meter.setAttribute("aria-hidden", "true");
  meter.append(document.createElement("i"));
  score.append(scoreRow, meter);
  const copyBlock = document.createElement("div");
  copyBlock.className = "p-copy";
  const when = document.createElement("p");
  when.className = "verdict-when";
  const outlook = document.createElement("div");
  outlook.className = "p-outlook";
  copyBlock.append(when, outlook);
  particulars.append(score, copyBlock);

  // Rendering test hook: `?sky=overcast` or `?sky=<low>,<mid>,<high>` paints
  // that cloud state on every morning. Honesty (R1, R3): a painted sky must
  // never pass as a forecast, so the override always ships with this marker.
  const skyOverride = skyOverrideFromSearch(location.search);
  if (skyOverride) {
    const note = document.createElement("p");
    note.className = "sky-test-note";
    const mark = document.createElement("mark");
    mark.textContent = "Test sky";
    note.append(
      mark,
      document.createTextNode(
        " — the clouds above are painted from the ?sky URL parameter," +
          " not from a forecast.",
      ),
    );
    copyBlock.append(note);
  }

  /* --- scene + panel + rails, wired together ------------------------- */
  const panel = createVerdictPanel({
    almanac,
    siteHost: siteJson.host,
    climatology: climatologyJson,
    sceneTargets: {
      headline: sceneHeadline,
      dateline: sceneDateline,
      scoreNum,
      meter,
      when,
      outlook,
    },
    onPickDate: (date) => {
      scrubber.setDate(date);
      applyDate(date);
    },
  });

  const scene = createScene({
    profile,
    almanac,
    observer,
    scaleNote: (text) => panel.setScaleNote(text),
  });

  const lightRail = createLightRail({
    onChange: (t) => scene.setLightT(t),
  });

  const applyDate = (date: string): void => {
    scene.setDate(date);
    panel.setDate(date);
    // The sky only ever shows weather the verdict actually holds for this
    // morning; every other date keeps the painted sky (R1, R3, R4). The one
    // exception is the ?sky test override, which announces itself on-page.
    scene.setWeather(skyOverride ?? panel.getMorning(date)?.outlook ?? null);
    const day = almanac.days.find((d) => d.date === date);
    lightRail.setContext({
      crossingUtc: day?.crossingUtc ?? null,
      timeZone: almanac.timeZone,
      // How far back THIS morning reaches (R7): the scene derived it from the
      // sun's own path when it took the date, above.
      lightTMin: scene.getLightBounds().min,
    });
    // The scene may have clamped the light when it took the date, and a
    // morning that reaches further back does not un-clamp it. Re-read the
    // scene's own position so the thumb never shows a minute the sky is not
    // painting (same contract as the boot reflect below).
    lightRail.reflect(scene.getLightT());
  };

  const scrubber = createScrubber({
    startDate: almanac.startDate,
    endDate: almanac.endDate,
    initialDate: initialDate(),
    windows: almanac.windows,
    todayDate: todayDate(),
    // "Best morning" means the VERDICT's recommendation (weather included)
    // once it has arrived; the window's astronomical peak until then.
    resolveBestDate: (current) =>
      panel.getRecommendedDate() ??
      upcomingWindow(almanac, current)?.peakDate ??
      current,
    extraRail: lightRail.element,
    onDateChange: (date) => applyDate(date),
  });

  // The page opens on the window's PEAK morning — the iconic frame, sun in
  // the V (THESIS). The Go-look verdict line directly below carries the
  // weather-aware recommendation, and the Best-morning jump scrubs the sky
  // to it. Opening on an off-peak recommendation would draw a sun away from
  // the notch under a sentence that cannot explain the offset.

  land.append(particulars, scrubber.element, panel.element);

  const page = document.createElement("div");
  page.className = "page";
  page.append(header, verdictSection, land);

  root.replaceChildren(...scene.layers, page);

  /* --- first render --------------------------------------------------- */
  applyDate(scrubber.getDate());
  lightRail.reflect(REST_LIGHT_T);

  // The verdict lands after the first paint: re-apply the scrubbed morning so
  // its outlook reaches the sky (U6) — without this, clouds never show on
  // first load.
  void panel.ready.then(() => applyDate(scrubber.getDate()));

  const remeasure = (): void => {
    scene.measure(land);
    scene.draw();
  };
  remeasure();
  window.addEventListener("resize", remeasure);
  // The ridge line is pinned to the top of the instrument, so anything that
  // moves the instrument — a resize, or the display face finally arriving —
  // has to move the horizon with it.
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(remeasure).observe(document.body);
  }
  document.fonts?.ready.then(remeasure).catch(() => undefined);

  // The one authored moment: the light comes up.
  scene.boot(() => lightRail.reflect(scene.getLightT()));
}

const app = document.querySelector<HTMLElement>("#app");
if (!app) {
  throw new Error("missing #app mount point in index.html");
}
mountApp(app);
