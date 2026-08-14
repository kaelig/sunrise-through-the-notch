// @vitest-environment happy-dom
/**
 * U11 banner tests (plan scenario 3, KTD13): while config/notch.json carries
 * validated:false the homepage shows a clearly visible "geometry not yet
 * validated" banner linking to /candidates.html; validated:true removes it.
 */

import { describe, expect, it } from "vite-plus/test";

import { createValidationBanner } from "./banner.ts";

describe("createValidationBanner", () => {
  it("renders the unvalidated-geometry banner while validated is false", () => {
    const banner = createValidationBanner({ validated: false });
    expect(banner).not.toBeNull();
    expect(banner!.textContent!.toLowerCase()).toContain(
      "geometry not yet validated",
    );
  });

  it("links the banner to the candidates page", () => {
    const banner = createValidationBanner({ validated: false });
    const link = banner!.querySelector("a");
    expect(link).not.toBeNull();
    expect(link!.getAttribute("href")).toBe("/candidates.html");
  });

  it("renders nothing once validated is true", () => {
    expect(createValidationBanner({ validated: true })).toBeNull();
  });
});
