import type { CSSProperties } from "react";
import type { Bleed } from "@veynode/keyboard/window";
import { BARS_AWAY } from "../bleed";

/**
 * Safe areas without padding the page: content runs to the screen edges and scrolls under the
 * notch, the Dynamic Island and the home indicator. Each page instead gets four CSS variables,
 * `--stack-inset-top` / `-right` / `-bottom` / `-left`, and the parts that must stay clear use
 * them: a sticky title bar pads its top, `PageScroll` ends with a spacer of the bottom inset so
 * the last row can scroll clear of the home indicator.
 *
 * Per edge: `true` the device inset (default), `false` none, or a CSS length that is added to
 * the device inset, for chrome laid over the page: `{ bottom: "50px" }` above a floating tab bar.
 */
export type SafeArea =
  | boolean
  | {
      readonly top?: boolean | string;
      readonly right?: boolean | string;
      readonly bottom?: boolean | string;
      readonly left?: boolean | string;
    };

export type Edge = "top" | "right" | "bottom" | "left";

const EDGES: readonly Edge[] = ["top", "right", "bottom", "left"];

/**
 * The device inset of one edge. An app can set `--stack-safe-top` and so on (a PWA with its own
 * title bar, an Electron window); otherwise the browser's `env(safe-area-inset-*)` applies.
 * Needs `viewport-fit=cover` in the viewport meta tag, or the browser reports 0.
 */
export function inset(edge: Edge): string {
  return `var(--stack-safe-${edge}, env(safe-area-inset-${edge}, 0px))`;
}

function valueOf(area: SafeArea | undefined, edge: Edge, bleed: Bleed | undefined): string {
  const setting = area === undefined || typeof area === "boolean" ? (area ?? true) : (area[edge] ?? true);
  const px = edge === "top" || edge === "bottom" ? (bleed?.[edge] ?? 0) : 0;
  // The view ends with the smallest window; what the bars have given back since is room below it.
  const past = px > 0 ? (edge === "bottom" ? `(${px}px - var(${BARS_AWAY}, 0px))` : `${px}px`) : undefined;
  const parts = [
    setting === false ? undefined : inset(edge),
    typeof setting === "string" ? setting : undefined,
    past,
  ].filter((p) => p !== undefined);
  if (parts.length === 0) return "0px";
  return parts.length === 1 && past === undefined ? (parts[0] as string) : `calc(${parts.join(" + ")})`;
}

/**
 * The `--stack-inset-*` variables for a region of the screen. `bleed`: how far the region runs past
 * the window at the top and the bottom (`useBleed`), which its content has to stay clear of as well.
 */
export function insetVars(area: SafeArea | undefined, bleed?: Bleed): CSSProperties {
  const vars: Record<string, string> = {};
  for (const edge of EDGES) vars[`--stack-inset-${edge}`] = valueOf(area, edge, bleed);
  return vars as CSSProperties;
}

/** The same area with `length` more kept clear at the bottom. */
export function raisedBy(area: SafeArea | undefined, length: string): SafeArea {
  const edges =
    area === undefined || typeof area === "boolean"
      ? { top: area ?? true, right: area ?? true, bottom: area ?? true, left: area ?? true }
      : area;
  return { ...edges, bottom: typeof edges.bottom === "string" ? `${edges.bottom} + ${length}` : length };
}

/** Padding from the `--stack-inset-*` variables around an element, for chrome that must stay clear. */
export function insetPadding(...edges: readonly Edge[]): CSSProperties {
  const style: CSSProperties = {};
  for (const edge of edges) {
    const value = `var(--stack-inset-${edge}, 0px)`;
    if (edge === "top") style.paddingTop = value;
    else if (edge === "right") style.paddingRight = value;
    else if (edge === "bottom") style.paddingBottom = value;
    else style.paddingLeft = value;
  }
  return style;
}
