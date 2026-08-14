/**
 * Unvalidated-geometry banner (U11, KTD13): while config/notch.json carries
 * `validated: false` the homepage leads with a clearly visible notice that the
 * rendered notch has not yet been confirmed against the real view east (F3),
 * linking to the candidates page where the owner picks the right notch. Once
 * the owner flips `validated` to true and redeploys, the banner disappears.
 */

/** The slice of the notch config the banner cares about. */
export interface ValidationState {
  validated: boolean;
}

/**
 * Returns the banner element while the geometry is unvalidated, or null once
 * `validated` is true — the caller simply mounts nothing.
 */
export function createValidationBanner(
  config: ValidationState,
): HTMLElement | null {
  if (config.validated) return null;

  const banner = document.createElement("aside");
  banner.className = "validation-banner";
  banner.setAttribute("role", "note");
  banner.setAttribute("aria-label", "Geometry validation notice");

  const copy = document.createElement("p");
  copy.className = "validation-banner-copy";
  copy.append(
    "Geometry not yet validated — the highlighted notch is the computed best guess and has not been confirmed against the real view east. ",
  );

  const link = document.createElement("a");
  link.href = "/candidates.html";
  link.textContent = "Review the notch candidates";
  copy.append(link, ".");

  banner.append(copy);
  return banner;
}
