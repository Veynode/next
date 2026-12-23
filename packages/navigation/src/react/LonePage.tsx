import { type CSSProperties, type HTMLAttributes, type ReactNode, useRef } from "react";
import type { Bleed } from "@veynode/keyboard/window";
import { useRunUnderBars } from "./bleed";
import { insetVars } from "./safe-area";

/** Of a view that fills the window: the part that runs past it, under Safari's bars, by what the insets keep clear. */
export const pastWindow = (past: Bleed): CSSProperties => ({
  position: "absolute",
  left: 0,
  right: 0,
  top: -past.top,
  bottom: -past.bottom,
  overflow: "hidden",
});

/**
 * A page that is in no stack: what an app shows in place of itself, as when it has failed or knows no such address. It
 * runs to the edges of the screen as the pages of `StackView` do, with the same `--stack-inset-*` to keep clear with,
 * and needs no `StackProvider`. The attributes are the page's own.
 */
export function LonePage({ style, ...props }: HTMLAttributes<HTMLDivElement>): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  const bleed = useRunUnderBars(root, true);
  return (
    <div
      ref={root}
      style={{
        position: "relative",
        width: "100%",
        height: "var(--stack-window, 100svh)",
        overflow: bleed.bottom > 0 ? "visible" : "hidden",
      }}
    >
      <div {...props} style={{ ...pastWindow(bleed), ...insetVars(true, bleed), ...style }} />
    </div>
  );
}
