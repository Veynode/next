/**
 * One page at a time. Every page in the stack stays mounted (lower ones hidden and inert), so
 * going up shows the page exactly as it was left, scroll and all, with nothing to restore.
 *
 * The moves it animates are judged from the stack (push, pop), never from which call caused
 * them. The page that leaves on a pop is kept in the same render as the new state and removed
 * when its animation ends, so no frame ever shows a stack without it: that was the flash.
 */
import {
  type CSSProperties,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Entry } from "../match";
import type { StackState } from "../navigator";
import { PageProvider, renderPage, useNavigator, usePreparedPage, useStackState } from "./context";
import { avoidKeyboard, getKeyboardState, isTextEntry, subscribeKeyboard } from "@veynode/keyboard";
import type { BrowserInfo } from "@veynode/keyboard/window";
import { BARS_AWAY } from "../bleed";
import { browserSwipesBack } from "../browser";
import { useRunUnderBars } from "./bleed";
import { pastWindow } from "./LonePage";
import { insetVars, raisedBy, type SafeArea } from "./safe-area";

export interface StackViewProps {
  readonly renderPage?: ((entry: Entry) => ReactNode) | undefined;
  /** Milliseconds. Default 320. */
  readonly duration?: number | undefined;
  /**
   * Animate moves made by the browser's own back and forward. Default true. Turn it off where
   * the browser animates its own swipe (Safari's edge swipe), or the page moves twice.
   */
  readonly animateHistory?: boolean | undefined;
  /**
   * Drag from the left edge to go up, with touch or a pen. Default: wherever the browser has no swipe
   * of its own. A tab on iOS has one once there is something to go back to; both would move the page.
   */
  readonly swipeBack?: boolean | undefined;
  /**
   * The safe-area insets each page gets as `--stack-inset-*` variables. Pages are not padded:
   * content runs to the screen edges. Default: the device insets on all four edges.
   */
  readonly safeArea?: SafeArea | undefined;
  /**
   * Run the pages under the status bar and the address bar of a Safari tab (iOS 26 and later), where
   * the view fills the window. The insets grow by as much, so pages need nothing for it. Default true.
   */
  readonly edgeToEdge?: boolean | undefined;
  /**
   * A tab bar over the root pages. It belongs to them: it moves with the root page, and the page that
   * is pushed slides over it. It stays mounted from one tab to the next. Place it with
   * `position: absolute; bottom: 0` (`left`, `right`) and keep its content clear with
   * `--stack-inset-bottom`; its own background then runs to the bottom of the screen.
   */
  readonly tabBar?: ReactNode;
  /** How much of a root page the tab bar covers, a CSS length without the safe area: `"44px"`. */
  readonly tabBarHeight?: string | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
}

/** It sets off gently: at more than an eighth of the way in the first frame, a slide is seen as a jump. */
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const UNDER_SHIFT = 0.28;
const EDGE = 28;
/** How far a finger goes before it is a swipe and not a tap or a scroll. */
const SLOP = 8;

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function shouldAnimate(state: StackState, animateHistory: boolean): boolean {
  const { kind, animate, source } = state.transition;
  if (kind !== "push" && kind !== "pop") return false;
  if (animate !== undefined) return animate;
  if (source === "history" && !animateHistory) return false;
  return !reducedMotion();
}

/** How much of the tab bar's height the root page keeps clear of now, from 0 to 1. */
const TAB_BAR_SHARE = "--stack-tab-bar-share";

/** None once the keyboard comes. As it goes, from `most` down to `room`, back in thirds. */
function tabBarShare(room: number, most: number): number {
  if (room <= 0) return 1;
  const left = room / most;
  return left > 2 / 3 ? 0 : left > 1 / 3 ? 0.33 : 0.67;
}

/** No height, so it takes no touches beside the bar; above the root page (both at 0), under every other. */
const BAR: CSSProperties = { position: "absolute", left: 0, right: 0, bottom: 0, height: 0, zIndex: 0 };

const layerBase: CSSProperties = {
  position: "absolute",
  inset: 0,
  boxSizing: "border-box",
  overflow: "hidden",
  display: "flex",
  flexDirection: "column",
  touchAction: "pan-y pinch-zoom", // without the second a page zoomed in on its title bar could not be zoomed out
  background: "var(--stack-page-bg, Canvas)",
};

/**
 * The page right under the top one is seen again within a frame of the browser's own back gesture,
 * which is too late to paint it: it stays painted, fully transparent. Those further down are hidden.
 */
function shown(visible: boolean, next: boolean): CSSProperties {
  if (visible) return { visibility: "visible" };
  return next ? { visibility: "visible", opacity: 0, willChange: "opacity" } : { visibility: "hidden" };
}

/** Drawn again when its entry is another one, not each time the view is. */
const Page = memo(({ entry, render }: { readonly entry: Entry; readonly render: (entry: Entry) => ReactNode }) => (
  <PageProvider entry={entry}>{render(entry)}</PageProvider>
));

export function StackView(props: StackViewProps): ReactNode {
  const state = useStackState();
  const navigator = useNavigator();
  const duration = props.duration ?? 320;
  const animated = shouldAnimate(state, props.animateHistory ?? true);
  const [doneSeq, setDoneSeq] = useState(-1);
  const [dragging, setDragging] = useState(false);
  const layers = useRef(new Map<string, HTMLDivElement>());
  const bar = useRef<HTMLDivElement>(null);
  /** What moves with a page: its layer, and the tab bar with a root page. */
  const partsOf = (entry: Entry | undefined): HTMLElement[] =>
    [entry && layers.current.get(entry.key), entry?.depth === 0 ? bar.current : undefined].filter((el) => el != null);
  const running = useRef<Animation[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const past = useRef(0);
  const placeEnd = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const [view, inner] = [root.current, pages.current];
    if (!view || !inner) return undefined;
    let room = 0;
    let most = 0;
    const safe = getComputedStyle(view).getPropertyValue("--stack-safe-bottom") || "env(safe-area-inset-bottom, 0px)";
    const end = (): void => {
      // What the browser took off the view itself, where it makes the room for the keyboard (Android).
      const { height, lift } = getKeyboardState();
      const taken = lift === 0 ? height : 0;
      const under = room + taken;
      inner.style.bottom = `${room - past.current}px`;
      // The pages end at the keyboard then, and not with the window.
      if (room > 0) inner.style.setProperty(BARS_AWAY, "0px");
      else inner.style.removeProperty(BARS_AWAY);
      // The tab bar stays where it is and the keyboard comes over it; the pages end where the keyboard starts.
      if (bar.current) {
        bar.current.style.bottom = `${-under}px`;
        if (under > 0) bar.current.style.setProperty("--stack-safe-bottom", safe);
        else bar.current.style.removeProperty("--stack-safe-bottom");
        // Nor does a root page keep clear of it then. In steps, not by the frame: the page is laid out for each.
        const share = taken > 0 ? 0 : tabBarShare(room, most);
        if (share < 1) inner.style.setProperty(TAB_BAR_SHARE, `${share}`);
        else inner.style.removeProperty(TAB_BAR_SHARE);
      }
    };
    placeEnd.current = end;
    end();
    const unsubscribe = subscribeKeyboard(end);
    const stop = avoidKeyboard(view, (px) => {
      most = px > room || px === 0 ? px : most;
      room = px;
      end();
    });
    return () => {
      unsubscribe();
      stop();
    };
  }, []);
  const bleed = useRunUnderBars(root, props.edgeToEdge ?? true);
  useLayoutEffect(() => {
    past.current = bleed.bottom;
    placeEnd.current();
  }, [bleed.bottom]);
  const focusBefore = useRef(new Map<string, Element>());
  const prevTop = useRef<Entry | undefined>(undefined);

  const top = state.stack.at(-1);
  const under = state.stack.at(-2);
  const inTransition = animated && doneSeq !== state.seq;
  const leaving =
    inTransition && state.transition.kind === "pop"
      ? state.transition.from.filter((e) => !state.stack.some((s) => s.key === e.key))
      : [];
  const leavingTop = leaving.at(-1);
  const below = inTransition && state.transition.kind === "push" ? state.transition.from.at(-1) : undefined;

  const rendered = [...state.stack, ...leaving];
  const prepared = usePreparedPage();
  if (prepared && !rendered.some(({ key }) => key === prepared.key)) rendered.push(prepared);
  const vars = insetVars(props.safeArea, bleed);
  const rootVars =
    props.tabBarHeight === undefined
      ? vars
      : insetVars(raisedBy(props.safeArea, `(${props.tabBarHeight}) * var(${TAB_BAR_SHARE}, 1)`), bleed);

  useLayoutEffect(() => {
    // A new move ends whatever the last one was still doing. Cancelled, not finished: a finished
    // exit keeps holding its page off screen, and the page may be the one that is coming back.
    for (const a of running.current) a.cancel();
    running.current = [];
    setDragging(false);
    for (const el of layers.current.values()) el.style.transform = "";
    if (bar.current) bar.current.style.transform = "";

    const previous = prevTop.current;
    prevTop.current = top;
    if (state.transition.kind === "push" && previous && document.activeElement) {
      focusBefore.current.set(previous.key, document.activeElement);
    }
    // Going back over several pages skips some: the element would keep all of its page.
    for (const key of focusBefore.current.keys())
      if (!state.stack.some((entry) => entry.key === key)) focusBefore.current.delete(key);
    if (top) {
      const saved = focusBefore.current.get(top.key);
      focusBefore.current.delete(top.key);
      const el = layers.current.get(top.key);
      if (state.transition.kind === "pop" && saved instanceof HTMLElement && saved.isConnected && !isTextEntry(saved))
        saved.focus({ preventScroll: true });
      else if (state.transition.kind !== "initial" && state.transition.kind !== "none") {
        // A field in the new page that asked for focus has it by now, and keeps it.
        if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
      }
    }

    if (!inTransition || !top) return;
    const opts: KeyframeAnimationOptions = { duration, easing: EASE };
    const anims: Animation[] = [];
    if (state.transition.kind === "push") {
      const enter = layers.current.get(top.key);
      const cover = top.route.phone === "cover";
      if (enter) {
        anims.push(
          enter.animate(
            cover
              ? [{ transform: "translateY(100%)" }, { transform: "translateY(0)" }]
              : [{ transform: "translateX(100%)" }, { transform: "translateX(0)" }],
            opts,
          ),
        );
      }
      if (!cover) {
        for (const behind of partsOf(below)) {
          anims.push(
            behind.animate([{ transform: "translateX(0)" }, { transform: `translateX(-${UNDER_SHIFT * 100}%)` }], {
              ...opts,
              fill: "forwards",
            }),
          );
        }
      }
    } else if (leavingTop) {
      const exit = layers.current.get(leavingTop.key);
      const cover = leavingTop.route.phone === "cover";
      if (exit) {
        anims.push(
          exit.animate(
            cover
              ? [{ transform: "translateY(0)" }, { transform: "translateY(100%)" }]
              : [{ transform: "translateX(0)" }, { transform: "translateX(100%)" }],
            { ...opts, fill: "forwards" },
          ),
        );
      }
      if (!cover) {
        for (const revealed of partsOf(top)) {
          anims.push(
            revealed.animate(
              [{ transform: `translateX(-${UNDER_SHIFT * 100}%)` }, { transform: "translateX(0)" }],
              opts,
            ),
          );
        }
      }
    }
    running.current = anims;
    const seq = state.seq;
    void Promise.all(anims.map((a) => a.finished))
      .catch(() => {})
      .then(() => setDoneSeq((d) => Math.max(d, seq)));
  }, [state.seq]);

  // The page behind holds its last frame until it is out of view, or it jumps back for a frame. Then
  // it is let go, or the hold would win over the finger in the next swipe.
  useLayoutEffect(() => {
    if (inTransition) return;
    for (const a of running.current) a.cancel();
    running.current = [];
  }, [inTransition]);

  // Edge swipe: drag the top page, reveal the one under it, and go up without a second animation.
  const drag = useRef<{
    id: number;
    x0: number;
    y0: number;
    t0: number;
    dx: number;
    width: number;
    started: boolean;
  } | null>(null);
  const swipeEnabled = props.swipeBack !== false && under !== undefined && top?.route.phone === "push";
  const leftToBrowser = (): boolean =>
    props.swipeBack === undefined && browserSwipesBack(window.navigator as BrowserInfo, window.history.length);

  // What scrolls inside a page does not keep to the `touch-action` of its layer: the browser would take the finger
  // for a scroll and cancel the pointer. Only this tells it otherwise, from the first move on, and React listens
  // passively. No listener where there is no swipe: a scroll has to wait for it.
  useEffect(() => {
    const view = root.current;
    if (!view || !swipeEnabled || leftToBrowser()) return undefined;
    const onTouchMove = (e: TouchEvent): void => {
      const d = drag.current;
      const finger = e.touches[0];
      if (!d || !finger || !e.cancelable) return;
      if (d.started || finger.clientX - d.x0 > Math.abs(finger.clientY - d.y0)) e.preventDefault();
    };
    view.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => view.removeEventListener("touchmove", onTouchMove);
  }, [swipeEnabled, props.swipeBack]);

  const setDrag = useCallback(
    (dx: number) => {
      if (!top || !under) return;
      const topEl = layers.current.get(top.key);
      const width = drag.current?.width ?? 1;
      if (topEl) topEl.style.transform = `translateX(${dx}px)`;
      for (const el of partsOf(under)) el.style.transform = `translateX(${-UNDER_SHIFT * width + dx * UNDER_SHIFT}px)`;
    },
    [top, under],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!swipeEnabled || e.pointerType === "mouse" || inTransition) return;
    // A drag that starts in a text field selects text or moves the caret; it is not a swipe.
    if (isTextEntry(e.target)) return;
    if (leftToBrowser()) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientX - rect.left > EDGE) return;
    // It does something of its own with every touch, as a remote screen does.
    if (getComputedStyle(e.target as Element).touchAction === "none") return;
    // Only watched for now: a captured pointer would take the click from a back button at the edge.
    drag.current = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      t0: e.timeStamp,
      dx: 0,
      width: rect.width,
      started: false,
    };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x0;
    if (!d.started) {
      const dy = Math.abs(e.clientY - d.y0);
      if (Math.max(Math.abs(dx), dy) < SLOP) return;
      if (dx <= dy) {
        drag.current = null; // a scroll, or a drag the other way
        return;
      }
      d.started = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // The pointer is already gone; the drag simply ends on the next up or cancel.
      }
      setDragging(true);
    }
    d.dx = Math.max(0, dx);
    setDrag(d.dx);
  };
  const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.started || !top || !under) return;
    const velocity = d.dx / Math.max(1, e.timeStamp - d.t0);
    const commit = e.type === "pointerup" && (d.dx > d.width * 0.35 || (velocity > 0.45 && d.dx > 24));
    const topEl = layers.current.get(top.key);
    const underEls = partsOf(under);
    const ms = Math.max(120, duration * (commit ? 1 - d.dx / d.width : d.dx / d.width));
    const opts: KeyframeAnimationOptions = { duration: ms, easing: EASE, fill: "forwards" };
    const anims = [
      topEl?.animate([{ transform: `translateX(${commit ? d.width : 0}px)` }], opts),
      ...underEls.map((el) =>
        el.animate([{ transform: `translateX(${commit ? 0 : -UNDER_SHIFT * d.width}px)` }], opts),
      ),
    ].filter((a) => a !== undefined);
    // The next move cancels these. A browser's back lands later than it is asked for, so after a
    // completed swipe the pages stay where they are until it does; letting go now would flash the
    // old page back into view.
    running.current = anims;
    const seq = state.seq;
    void Promise.all(anims.map((a) => a.finished)).then(
      () => {
        if (navigator.getState().seq !== seq) return;
        if (commit && navigator.up({ animate: false })) return;
        for (const a of anims) a.cancel();
        for (const el of [topEl, ...underEls]) if (el) el.style.transform = "";
        setDragging(false);
      },
      () => {}, // cancelled by another move, which has put the pages where they belong
    );
  };

  const isVisible = (entry: Entry): boolean =>
    entry.key === top?.key ||
    entry.key === leavingTop?.key ||
    entry.key === below?.key ||
    (dragging && entry.key === under?.key) ||
    // a cover page leaves the page under it in view
    (top?.route.phone === "cover" && entry.key === under?.key);
  const rootEntry = state.stack[0];

  return (
    <div
      ref={root}
      className={props.className}
      // An open overlay is modal: the pages behind it take no focus and no reader.
      inert={state.overlays.length > 0}
      style={{
        position: "relative",
        overflow: bleed.bottom > 0 ? "visible" : "hidden",
        height: "100%",
        ...props.style,
      }}
      data-stack-view=""
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      {/* Ends above the keyboard, so a bar at the foot of a page rides up with it. */}
      <div ref={pages} style={pastWindow(bleed)}>
        {rendered.map((entry) => {
          const isTop = entry.key === top?.key;
          const z = leaving.includes(entry) ? 1000 + entry.depth : entry.depth;
          return (
            <div
              key={entry.key}
              ref={(el) => {
                if (el) layers.current.set(entry.key, el);
                else layers.current.delete(entry.key);
              }}
              data-stack-page={entry.name}
              data-stack-depth={entry.depth}
              data-stack-top={isTop ? "" : undefined}
              tabIndex={-1}
              inert={!isTop}
              aria-hidden={!isTop}
              style={{
                ...layerBase,
                ...(entry.depth === 0 ? rootVars : vars),
                zIndex: z,
                ...shown(isVisible(entry), entry.key === under?.key),
                outline: "none",
              }}
            >
              <Page entry={entry} render={props.renderPage ?? renderPage} />
            </div>
          );
        })}
        {props.tabBar !== undefined && rootEntry && (
          <div
            ref={(el) => {
              bar.current = el;
              placeEnd.current();
            }}
            data-stack-tab-bar=""
            inert={rootEntry.key !== top?.key}
            style={{ ...BAR, ...vars, ...shown(isVisible(rootEntry), rootEntry.key === under?.key) }}
          >
            {props.tabBar}
          </div>
        )}
      </div>
    </div>
  );
}
