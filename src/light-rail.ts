/**
 * The LIGHT rail: a native range input sweeping the sun along its rise path,
 * minutes relative to the selected morning's published ridge crossing. At
 * t = 0 the sun's upper limb sits exactly on the ridge — first light, the
 * moment the published time names. The readout shows the resulting local
 * clock time (from the almanac's crossing, never client astronomy) plus the
 * relative offset.
 */

import { LIGHT_T_MAX, LIGHT_T_MIN, REST_LIGHT_T } from "./scene.ts";

const MINUTE_MS = 60_000;

let lightRailInstanceCounter = 0;

export interface LightRailContext {
  /** The selected morning's published crossing instant, or null. */
  crossingUtc: string | null;
  timeZone: string;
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

  const slider = document.createElement("input");
  slider.type = "range";
  slider.id = sliderId;
  slider.min = String(LIGHT_T_MIN);
  slider.max = String(LIGHT_T_MAX);
  slider.step = "1";
  slider.className = "light-slider";
  track.append(slider);

  const readout = document.createElement("output");
  readout.className = "rail-read light-read";
  readout.setAttribute("for", sliderId);

  element.append(label, track, readout);

  let context: LightRailContext = { crossingUtc: null, timeZone: "UTC" };
  let current = REST_LIGHT_T;

  const render = (): void => {
    const t = Math.round(current);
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
    slider.style.setProperty(
      "--p",
      `${(((t - LIGHT_T_MIN) / (LIGHT_T_MAX - LIGHT_T_MIN)) * 100).toFixed(1)}%`,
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
