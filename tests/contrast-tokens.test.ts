/**
 * U10 palette guard (R8, R12): the design tokens in src/styles.css must meet
 * WCAG contrast at the token level. Axe cannot check SVG contrast (axe-core
 * issue #1819), so the silhouette colors — sky, terrain, sun track, notch
 * highlight, crossing marker — are asserted here against the 1.4.11 non-text
 * minimum (3:1), and every text-on-background pair against 1.4.3 (4.5:1).
 *
 * Tokens are parsed straight from the stylesheet: each is a
 * `--color-*: light-dark(#rrggbb, #rrggbb)` declaration, so the light and the
 * dark scheme are both guarded.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

interface TokenPair {
  light: string;
  dark: string;
}

const TOKEN_PATTERN =
  /--(color-[a-z0-9-]+):\s*light-dark\(\s*(#[0-9a-fA-F]{6})\s*,\s*(#[0-9a-fA-F]{6})\s*\)/g;

function parseTokens(source: string): Map<string, TokenPair> {
  const tokens = new Map<string, TokenPair>();
  for (const match of source.matchAll(TOKEN_PATTERN)) {
    const name = match[1];
    const light = match[2];
    const dark = match[3];
    if (name !== undefined && light !== undefined && dark !== undefined) {
      tokens.set(name, { light, dark });
    }
  }
  return tokens;
}

/** WCAG 2.x relative luminance of a #rrggbb color. */
function relativeLuminance(hex: string): number {
  const channel = (offset: number): number => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
  );
}

/** WCAG contrast ratio between two #rrggbb colors, >= 1. */
function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

const tokens = parseTokens(css);

/** [foreground token, background token] — body copy and control text, 4.5:1. */
const TEXT_PAIRS: readonly [string, string][] = [
  ["color-ink", "color-bg"],
  ["color-ink", "color-surface"],
  ["color-ink", "color-field"],
  ["color-ink", "color-mark-bg"],
  ["color-ink-muted", "color-bg"],
  ["color-accent-ink", "color-bg"],
];

/** [foreground token, background token] — SVG scene and borders, 3:1 (1.4.11). */
const GRAPHIC_PAIRS: readonly [string, string][] = [
  ["color-terrain", "color-sky"],
  ["color-sun", "color-sky"],
  ["color-notch", "color-sky"],
  ["color-track-below", "color-sky"],
  ["color-marker-dot", "color-sky"],
  ["color-border", "color-surface"],
  ["color-border", "color-bg"],
];

function pairValue(name: string, scheme: keyof TokenPair): string {
  const token = tokens.get(name);
  if (!token) throw new Error(`token --${name} missing from src/styles.css`);
  return token[scheme];
}

describe("design-token palette contrast", () => {
  it("defines every token the contrast pairs reference", () => {
    const referenced = new Set(
      [...TEXT_PAIRS, ...GRAPHIC_PAIRS].flat(),
    );
    for (const name of referenced) {
      expect(tokens.has(name), `--${name} defined as light-dark(#hex, #hex)`).toBe(
        true,
      );
    }
  });

  for (const scheme of ["light", "dark"] as const) {
    describe(`${scheme} scheme`, () => {
      it.for(TEXT_PAIRS)("text %s on %s >= 4.5:1", ([fg, bg]) => {
        const ratio = contrastRatio(pairValue(fg, scheme), pairValue(bg, scheme));
        expect(
          ratio,
          `--${fg} (${pairValue(fg, scheme)}) on --${bg} (${pairValue(bg, scheme)})`,
        ).toBeGreaterThanOrEqual(4.5);
      });

      it.for(GRAPHIC_PAIRS)("graphic %s on %s >= 3:1", ([fg, bg]) => {
        const ratio = contrastRatio(pairValue(fg, scheme), pairValue(bg, scheme));
        expect(
          ratio,
          `--${fg} (${pairValue(fg, scheme)}) on --${bg} (${pairValue(bg, scheme)})`,
        ).toBeGreaterThanOrEqual(3);
      });
    });
  }
});
