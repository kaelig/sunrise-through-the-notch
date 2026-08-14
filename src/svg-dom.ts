/**
 * The two lines of SVG DOM boilerplate every scene in this app needs.
 *
 * Kept separate from silhouette.ts so the candidates page can share the helper
 * without pulling astronomy-engine into its bundle.
 */

export const SVG_NS = "http://www.w3.org/2000/svg";

/** Creates an SVG element, optionally with a `class` attribute. */
export function svgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  className?: string,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (className !== undefined) node.setAttribute("class", className);
  return node;
}
