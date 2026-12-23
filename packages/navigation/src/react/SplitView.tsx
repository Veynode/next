/**
 * The stack laid out in regions: each slot shows the deepest page that fills it. The same
 * stack as on a phone, so resizing the window never loses or reorders a page.
 */
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef } from "react";
import { slotEntries } from "../layout";
import { avoidKeyboard } from "@veynode/keyboard";
import type { Entry } from "../match";
import { PageProvider, renderPage, useStackState } from "./context";
import { insetVars, type SafeArea } from "./safe-area";

export interface SplitViewProps {
  /**
   * Fill the view with `height: 100%`, not `100vh` or `100dvh`: the keyboard takes its room from the
   * view, and a fixed height inside cannot give any (the window then pans to the field instead).
   *
   * Arranges the slots; `slots.main` is the rendered page, or `undefined` when no page fills it.
   */
  readonly layout: (slots: Readonly<Record<string, ReactNode>>, entries: Readonly<Record<string, Entry>>) => ReactNode;
  readonly renderPage?: ((entry: Entry) => ReactNode) | undefined;
  readonly className?: string | undefined;
  /** The view fills its parent (`height: 100%`); a parent without a height needs one here, e.g. `100dvh`. */
  readonly style?: CSSProperties | undefined;
  /**
   * The safe-area insets, as `--stack-inset-*` variables on the whole layout. Nothing is padded:
   * the layout pads its outer columns (a phone held sideways is wide enough to split, with the
   * notch at one side), and every column's title bar and `PageScroll` use the top and bottom.
   */
  readonly safeArea?: SafeArea | undefined;
}

export function SplitView(props: SplitViewProps): ReactNode {
  const state = useStackState();
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const view = root.current;
    return view ? avoidKeyboard(view, (px) => (view.style.paddingBottom = px > 0 ? `${px}px` : "")) : undefined;
  }, []);
  const entries = slotEntries(state.stack);
  const slots: Record<string, ReactNode> = {};
  for (const [slot, entry] of Object.entries(entries)) {
    // Keyed by entry: another page in the same slot is a fresh mount, so no state leaks between them.
    slots[slot] = (
      <PageProvider key={entry.key} entry={entry}>
        {(props.renderPage ?? renderPage)(entry)}
      </PageProvider>
    );
  }
  return (
    <div
      ref={root}
      data-split-view=""
      className={props.className}
      // An open overlay is modal: the pages behind it take no focus and no reader.
      inert={state.overlays.length > 0}
      style={{
        height: "100%",
        ...insetVars(props.safeArea),
        ...props.style,
        boxSizing: "border-box", // the keyboard takes its room as padding at the bottom
      }}
    >
      {props.layout(slots, entries)}
    </div>
  );
}
