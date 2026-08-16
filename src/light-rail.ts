/**
 * The LIGHT rail: a native range input sweeping the sun along its rise path,
 * minutes relative to the selected morning's published ridge crossing. At
 * t = 0 the sun's upper limb sits exactly on the ridge — first light, the
 * moment the published time names. The readout shows the resulting local
 * clock time (from the almanac's crossing, never client astronomy) plus the
 * relative offset.
 *
 * The track's lower end belongs to the morning, not to the rail: the scene
 * derives how far back this date can go before the sky stops changing, and
 * hands it over with the crossing (R7, KTD8).
 */

import { LIGHT_T_MAX, LIGHT_T_MIN, REST_LIGHT_T, clampLightT } from "./scene.ts";

const MINUTE_MS = 60_000;

let lightRailInstanceCounter = 0;

export interface LightRailContext {
  /** The selected morning's published crossing instant, or null. */
  crossingUtc: string | null;
  timeZone: string;
  /**
   * How far back this morning reaches, minutes relative to the crossing
   * (R7, KTD8). The scene derives it from the sun's own path, so the rail's
   * lower bound is real darkness on THIS date rather than a fixed constant.
   */
  lightTMin: number;
}

export interface LightRailOptions {
  onChange: (t: number) => void;
}

export interface LightRail {
  element: HTMLElement;
  /** Reflects a light position set elsewhere (boot animation, reset). */
  reflect(t: number): void;
  /** Points the readout at a new morning's published crossing. */
  setContext(context: LightRailContext): void;
}

function clockAt(crossingUtc: string, timeZone: string, t: number): string {
  const formatter = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
  return formatter.format(new Date(Date.parse(crossingUtc) + t * MINUTE_MS));
}

export function createLightRail(options: LightRailOptions): LightRail {
  lightRailInstanceCounter += 1;
  const sliderId = `light-rail-${lightRailInstanceCounter}`;

  const element = document.createElement("div");
  element.className = "rail rail--light";

  const label = document.createElement("label");
  label.htmlFor = sliderId;
  label.className = "rail-label";
  label.textContent = "Light";

  const track = document.createElement("div");
  track.className = "rail-track";

  // The drawn line lives on its own element with the same insets as the
  // morning rail's tick baseline, so the two rails' lines are exactly the
  // same width; the native slider track stays transparent (see styles.css).
  const line = document.createElement("div");
  line.className = "light-line";
  line.setAttribute("aria-hidden", "true");
  line.append(document.createElement("i"));

  const slider = document.createElement("input");
  slider.type = "range";
  slider.id = sliderId;
  slider.max = String(LIGHT_T_MAX);
  slider.step = "1";
  slider.className = "light-slider";
  track.append(line, slider);

  const readout = document.createElement("output");
  readout.className = "rail-read light-read";
  readout.setAttribute("for", sliderId);

  element.append(label, track, readout);

  let context: LightRailContext = {
    crossingUtc: null,
    timeZone: "UTC",
    lightTMin: LIGHT_T_MIN,
  };
  let current = REST_LIGHT_T;

  const render = (): void => {
    const floor = context.lightTMin;
    // A morning that reaches less far back than the last one cannot leave the
    // thumb outside its own track.
    // Round first: the rail's steps are whole minutes, and the clamp is the
    // scene's own, so the thumb can never sit where the light may not go.
    const t = clampLightT(Math.round(current), floor);
    slider.min = String(floor);
    slider.value = String(t);
    const rel =
      t === 0 ? "first light" : t < 0 ? `${-t} min before` : `${t} min after`;
    const shown =
      context.crossingUtc === null
        ? null
        : clockAt(context.crossingUtc, context.timeZone, t);
    readout.textContent = shown === null ? rel : `${shown} · ${rel}`;
    slider.setAttribute(
      "aria-valuetext",
      t === 0
        ? "the moment the sun's upper limb reaches the ridge"
        : `${Math.abs(t)} minutes ${t < 0 ? "before" : "after"} the sun reaches the ridge`,
    );
    // On the track, not the slider: the line that reads it is a sibling.
    track.style.setProperty(
      "--p",
      `${(((t - floor) / (LIGHT_T_MAX - floor)) * 100).toFixed(1)}%`,
    );
  };

  slider.addEventListener("input", () => {
    current = Number(slider.value);
    render();
    options.onChange(current);
  });

  render();

  return {
    element,
    reflect(t: number): void {
      current = t;
      render();
    },
    setContext(next: LightRailContext): void {
      context = next;
      render();
    },
  };
}
