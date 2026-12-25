/**
 * The one place overlays render. An overlay is a search parameter, so it survives a reload,
 * Back closes it, and no component keeps an `open` flag of its own.
 * A dialog in split mode, a sheet from the bottom in stack mode.
 */
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BARS_AWAY } from "../bleed";
import type { Mode } from "../layout";
import type { OverlayEntry } from "../match";
import { type OverlayComponent, useMode, useNavigator, useStackState } from "./context";
import { isTextEntry } from "@veynode/keyboard";
import type { Bleed } from "@veynode/keyboard/window";
import { useBleed } from "./bleed";
import { inset, insetVars } from "./safe-area";

export interface OverlayRenderProps {
  readonly overlay: OverlayEntry;
  readonly close: () => void;
  readonly mode: Mode;
  /** The top overlay; the others are inert. */
  readonly top: boolean;
  /** Closed, and on its way off the screen. The frame says when it is gone with `onGone`; until then it stays. */
  readonly closing: boolean;
  readonly onGone: () => void;
  readonly content: ReactNode;
}

export interface OverlayHostProps {
  /**
   * Replaces the default frame (backdrop and panel). The frame then does for itself what the default
   * one does: the `--stack-inset-*` variables for the safe areas, and `bottom: var(--stack-keyboard, 0px)`
   * on whatever is fixed to the screen, or the keyboard covers it. Under Safari's bars `position: fixed`
   * in a frame means the whole screen, not the window, and the insets are larger by the difference.
   * There a frame also asks for its taps (`pointer-events: auto`), so that one in a portal of its own is
   * not covered by the empty screen it leaves here. It has to call `onGone` once it has closed.
   */
  readonly render?: ((props: OverlayRenderProps) => ReactNode) | undefined;
  /** Escape closes the top overlay. Default true. */
  readonly closeOnEscape?: boolean | undefined;
}

export function OverlayHost(props: OverlayHostProps): ReactNode {
  const state = useStackState();
  const navigator = useNavigator();
  const mode = useMode();
  const closeOnEscape = props.closeOnEscape ?? true;
  const restore = useRef<(Element | null)[]>([]);
  const count = state.overlays.length;

  // A closed overlay stays, out of reach, until its frame has left the screen. Kept in the same
  // render that drops it from the state, so it is never missing for a frame.
  const [previous, setPrevious] = useState(state.overlays);
  const [leaving, setLeaving] = useState<readonly OverlayEntry[]>([]);
  if (previous !== state.overlays) {
    const open = new Set(state.overlays.map((o) => o.key));
    setPrevious(state.overlays);
    setLeaving(
      [...leaving.filter((l) => !previous.some((p) => p.key === l.key)), ...previous].filter((o) => !open.has(o.key)),
    );
  }

  // What had focus before each overlay. Read while rendering: by the time an effect here runs,
  // the overlay's own effects have moved focus into it.
  if (typeof document !== "undefined")
    while (restore.current.length < count) restore.current.push(document.activeElement);

  useEffect(() => {
    if (!closeOnEscape || count === 0) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        navigator.closeOverlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeOnEscape, count, navigator]);

  // Focus goes back to where it was when the lowest of the closed overlays opened.
  useLayoutEffect(() => {
    if (restore.current.length > count) {
      const before = restore.current[count];
      restore.current.length = count;
      if (!(before instanceof HTMLElement) || !before.isConnected) return;
      // On a touch screen a field does not get it back: closing a sheet lowers the keyboard, as it does
      // natively; the page behind keeps its field, unfocused. With a real keyboard one goes on writing.
      if (!isTextEntry(before) || !matchMedia("(pointer: coarse)").matches) before.focus({ preventScroll: true });
    }
  }, [count]);

  return (
    <>
      {[...state.overlays, ...leaving].map((overlay) => {
        const closing = leaving.includes(overlay);
        // Only this one: a second tap on a backdrop must not close what is under it as well.
        const close = (): void => navigator.closeOverlay({ from: overlay });
        const View = overlay.config.view as OverlayComponent | undefined;
        const top = !closing && overlay.index === count - 1;
        const onGone = (): void => setLeaving((list) => list.filter((o) => o !== overlay));
        const content = View ? <View overlay={overlay} close={close} closing={closing} onGone={onGone} /> : null;
        const frame = { overlay, close, mode, top, closing, onGone, content };
        // The default frame has hooks, so it must be a component, not a call.
        return (
          <Screen key={overlay.key} index={overlay.index}>
            {overlay.config.bare ? (
              <div inert={!top}>{content}</div>
            ) : props.render ? (
              props.render(frame)
            ) : (
              <DefaultOverlay {...frame} />
            )}
          </Screen>
        );
      })}
    </>
  );
}

/**
 * What the frames are fixed to. Safari clips a box fixed to the window at its bars; where the pages
 * run under those, this one is as large as they are, and what is fixed inside is fixed to it instead.
 */
function Screen(props: { readonly index: number; readonly children: ReactNode }): ReactNode {
  const bleed = useBleed();
  const style =
    bleed.bottom > 0
      ? ({
          position: "absolute",
          width: "100vw",
          height: `calc(100dvh + ${bleed.top + bleed.bottom}px)`,
          contain: "layout",
          zIndex: 2000 + props.index * 2,
          pointerEvents: "none",
          [BARS_AWAY]: "0px", // it grows with the window: its foot is always as far below the window's
        } as CSSProperties)
      : {};
  return (
    <div style={{ ...style, ...insetVars(true, bleed) }}>
      {bleed.bottom > 0 && <InPlace bleed={bleed} />}
      {props.children}
    </div>
  );
}

/**
 * Puts the screen around it in its place. Before the overlay in there and not in `Screen` itself, whose effects run
 * after those of the overlay: one that measures itself as it mounts would find itself somewhere else.
 */
function InPlace({ bleed }: { readonly bleed: Bleed }): ReactNode {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    // Its place counts from the nearest positioned ancestor, wherever the host is; the document's top is what is meant.
    el.style.top = el.style.left = "0px";
    const box = el.getBoundingClientRect();
    el.style.top = `${-(box.top + window.scrollY)}px`;
    el.style.left = `${-box.left}px`;
  }, [bleed]);
  return <span ref={ref} hidden />;
}

function DefaultOverlay(props: OverlayRenderProps): ReactNode {
  const panel = useRef<HTMLDivElement>(null);
  const sheet = props.mode === "stack";
  const { closing } = props;
  const onGone = useRef(props.onGone);
  onGone.current = props.onGone;
  useLayoutEffect(() => {
    const el = panel.current;
    const behind = el?.parentElement;
    if (!el || !behind) return;
    // A field in the overlay that asked for focus has it by now, and keeps it.
    if (!closing && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (closing) onGone.current();
      return;
    }
    const away: Keyframe = sheet ? { transform: "translateY(100%)" } : { opacity: 0, transform: "scale(0.96)" };
    const here: Keyframe = sheet ? { transform: "translateY(0)" } : { opacity: 1, transform: "scale(1)" };
    const timing: KeyframeAnimationOptions = {
      duration: sheet ? 300 : 180,
      easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      fill: closing ? "forwards" : "none",
    };
    const dim: Keyframe = { backgroundColor: "transparent" };
    const lit: Keyframe = { backgroundColor: getComputedStyle(behind).backgroundColor };
    const move = el.animate(closing ? [here, away] : [away, here], timing);
    const fade = behind.animate(closing ? [lit, dim] : [dim, lit], timing);
    if (closing)
      move.finished.then(
        () => onGone.current(),
        () => {},
      );
    return () => {
      move.cancel();
      fade.cancel();
    };
  }, [sheet, closing]);

  // A dialog keeps clear of every edge. A sheet runs to the bottom of the screen and pads its
  // own content above the home indicator, so its background fills the corner.
  const backdrop: CSSProperties = {
    position: "fixed",
    inset: 0,
    boxSizing: "border-box",
    paddingTop: "var(--stack-inset-top)",
    paddingRight: inset("right"),
    paddingLeft: inset("left"),
    // The keyboard lifts a sheet and a dialog alike; with it up the bottom inset is already 0.
    paddingBottom: sheet
      ? "var(--stack-keyboard, 0px)"
      : "calc(var(--stack-inset-bottom) + var(--stack-keyboard, 0px))",
    zIndex: 2000 + props.overlay.index * 2,
    background: "var(--stack-backdrop, rgb(0 0 0 / 0.35))",
    display: "flex",
    alignItems: sheet ? "flex-end" : "center",
    justifyContent: "center",
  };
  const box: CSSProperties = sheet
    ? {
        width: "100%",
        maxHeight: "92%",
        borderRadius: "16px 16px 0 0",
        paddingBottom: "var(--stack-inset-bottom)",
        boxSizing: "border-box",
      }
    : { width: "min(520px, calc(100% - 48px))", maxHeight: "calc(100% - 96px)", borderRadius: 14 };
  return (
    <div
      style={{ ...backdrop, pointerEvents: closing ? "none" : "auto" }}
      inert={!props.top}
      data-stack-overlay={props.overlay.id}
      onClick={props.close}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={props.overlay.config.title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        style={{
          ...box,
          overflow: "auto",
          outline: "none",
          background: "var(--stack-overlay-bg, Canvas)",
          boxShadow: "0 12px 40px rgb(0 0 0 / 0.25)",
        }}
      >
        {props.content}
      </div>
    </div>
  );
}
