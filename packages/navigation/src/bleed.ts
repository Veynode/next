/**
 * Edge to edge in a Safari tab. Since iOS 26 the status bar and the floating address bar lie over
 * the page, but Safari lays the page out between them and reports no safe area for either. What it
 * does paint under them is the document: whatever part of it is scrolled out above and below the
 * window. So the document is made taller than the window at both ends, the window is held in place in
 * between, and a view that fills the window runs as far past it, up and down.
 *
 * Nothing else moves: the app's own layout keeps the place and the size it had in the window. A
 * `position: fixed` box does not take part, Safari clips it to the window.
 *
 * A page can learn what Safari's chrome takes together, not how that is divided. Both ends therefore
 * run on a little past the edge of the screen, where nobody sees it; what must stay clear is measured
 * from the window, which is exact. What has to end at the edge of the screen itself, such as a picture
 * that fills it, has `edgesFor`, which goes by what was measured.
 */

import {
  type Bleed,
  type BrowserInfo,
  getBleed,
  holdWindow,
  NO_BLEED,
  onIos,
  setBleed,
  windowPan,
} from "@veynode/keyboard/window";

/** On `<html>` while the page runs under the bars. */
const TOP = "--stack-bleed-top";
const BOTTOM = "--stack-bleed-bottom";
const EDGE_TOP = "--stack-edge-top";
const EDGE_BOTTOM = "--stack-edge-bottom";
/**
 * How much the window has grown at its foot, the bars taking less than all of them do: the person hid the toolbar, and
 * only a small address is left. What is measured from the foot of the smallest window has this much more room.
 */
export const BARS_AWAY = "--stack-bars-away";
const ATTRIBUTE = "data-stack-bleed";
/** More than any phone's bars. A small window on an iPad would otherwise ask for most of a screen. */
const MOST = 200;
/** The tallest status bar of an iPhone is 68. More would show: a page that slides in brings it along as an empty band. */
const MOST_TOP = 72;

/** A Safari whose bars lie over the page: a tab on iOS 26 or later, not an app on the home screen. */
export function barsOverPage(nav: BrowserInfo): boolean {
  if (nav.standalone || !onIos(nav)) return false;
  // The system's version is frozen in there. Other browsers on iOS name no `Version`; they have their own bars.
  return Number(/Version\/(\d+)/.exec(nav.userAgent)?.[1] ?? 0) >= 26;
}

/** What the bars take of the screen's height; `window` is the smallest one, with every bar out. */
export function bleedFor(box: { readonly screen: number; readonly window: number }): Bleed {
  const bars = Math.min(MOST, Math.max(0, Math.ceil(box.screen - box.window)));
  return bars > 0 ? { top: Math.min(MOST_TOP, bars), bottom: bars } : NO_BLEED;
}

/** Safari's address bar at the foot with the home indicator, the same on every iPhone (iOS 27.3: SE, 15, 16e, 17, Air). */
const FOOT = 98;
/** The lowest status bar, of an iPhone with a home button. */
const LEAST_TOP = 20;

/** How far the edges of the screen are from those of the window. Nothing where the bars are not the usual ones. */
export function edgesFor(box: { readonly screen: number; readonly window: number }): Bleed {
  const top = Math.ceil(box.screen - box.window) - FOOT;
  return top >= LEAST_TOP && top <= MOST_TOP ? { top, bottom: FOOT } : NO_BLEED;
}

function heightOf(css: string): number {
  const probe = document.createElement("div");
  probe.style.cssText = `position:fixed;top:0;width:0;height:${css};visibility:hidden;pointer-events:none`;
  document.body.append(probe);
  const { height } = probe.getBoundingClientRect();
  probe.remove();
  return height;
}

function heights(): { screen: number; window: number } {
  // iOS gives the screen as it is held upright, however it is held.
  const { width, height } = window.screen;
  const sideways = window.matchMedia("(orientation: landscape)").matches;
  return { screen: sideways ? Math.min(width, height) : Math.max(width, height), window: heightOf("100svh") };
}

let holders = 0;
let release: () => void = () => {};
/** Longer than a turn of the phone takes to settle. */
const SETTLES = 1500;
let stopSettling: () => void = () => {};

/**
 * Turning the phone can end the bleed (the app shows another layout), and iOS puts the window back to
 * where it was scrolled some 400 ms later, when there is nothing left to scroll. It is undone.
 */
function settle(): void {
  const back = (): void => {
    const doc = document.documentElement;
    if (doc.scrollHeight <= doc.clientHeight + 1) holdWindow(); // the keyboard may still pan it
  };
  window.addEventListener("scroll", back, { passive: true });
  window.addEventListener("resize", back);
  const timer = setTimeout(() => stopSettling(), SETTLES);
  stopSettling = () => {
    clearTimeout(timer);
    window.removeEventListener("scroll", back);
    window.removeEventListener("resize", back);
    stopSettling = () => {};
  };
}

function start(): () => void {
  stopSettling();
  const root = document.documentElement;
  const style = document.createElement("style");
  // The window is moved by script alone. The room is the body's padding, so the app stays where it was.
  style.textContent =
    `html[${ATTRIBUTE}] { overflow: hidden !important; ${BARS_AWAY}: calc(100dvh - 100svh); }` +
    // Safari says it in one step as the bar goes, and in three as it comes.
    `@property ${BARS_AWAY} { syntax: "<length>"; inherits: true; initial-value: 0px; }` +
    `@media (prefers-reduced-motion: no-preference) { html[${ATTRIBUTE}] { transition: ${BARS_AWAY} 180ms cubic-bezier(0.2, 0, 0, 1); } }` +
    `html[${ATTRIBUTE}] body { box-sizing: content-box !important; padding-top: var(${TOP}) !important; padding-bottom: var(${BOTTOM}) !important; }`;
  document.head.append(style);
  const restoration = history.scrollRestoration;
  history.scrollRestoration = "manual";

  const set = (next: Bleed, edges = NO_BLEED): void => {
    if (next.bottom > 0) {
      root.style.setProperty(TOP, `${next.top}px`);
      root.style.setProperty(BOTTOM, `${next.bottom}px`);
      root.style.setProperty(EDGE_TOP, `${edges.top}px`);
      root.style.setProperty(EDGE_BOTTOM, edges.bottom > 0 ? `calc(${edges.bottom}px - var(${BARS_AWAY}))` : "0px");
      root.setAttribute(ATTRIBUTE, "");
    } else {
      for (const name of [TOP, BOTTOM, EDGE_TOP, EDGE_BOTTOM]) root.style.removeProperty(name);
      root.removeAttribute(ATTRIBUTE);
    }
    setBleed(next);
  };
  const measure = (): void => {
    const box = heights();
    set(bleedFor(box), edgesFor(box));
  };
  const onResize = (): void => {
    // Also when only the height is new: a page that loads as Safari opens is there before the bars are, and finds none.
    // What the keyboard and a smaller address bar change is not in the amount.
    measure();
    holdWindow();
  };
  window.addEventListener("scroll", holdWindow, { passive: true });
  window.addEventListener("resize", onResize);
  window.addEventListener("pageshow", holdWindow);
  measure();
  return () => {
    window.removeEventListener("scroll", holdWindow);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("pageshow", holdWindow);
    set(NO_BLEED);
    style.remove();
    history.scrollRestoration = restoration;
    settle();
  };
}

/** The window scrolls, and not because of what this view already lays out past its own box. */
function scrollsWithout(view: HTMLElement): boolean {
  const { overflow } = view.style;
  view.style.overflow = "hidden";
  const doc = document.documentElement;
  const scrolls = doc.scrollHeight > doc.clientHeight + 1;
  view.style.overflow = overflow;
  return scrolls;
}

/** The box is as large as the window and in its place. */
function fillsWindow(el: HTMLElement): boolean {
  const box = el.getBoundingClientRect();
  return (
    Math.abs(box.top + windowPan()) <= 1 && box.width >= window.innerWidth - 1 && box.height >= heightOf("100svh") - 1
  );
}

const here = (): boolean => typeof window !== "undefined" && barsOverPage(navigator as BrowserInfo);

/**
 * What `runUnderBars` will most likely come to, for the first render: pages measure themselves as they
 * mount (a chat goes to its end), before a view above them can look at its own box.
 */
export function likelyBleed(): Bleed {
  const bleed = getBleed();
  if (bleed.bottom > 0 || !here()) return bleed;
  return bleedFor(heights());
}

/**
 * Lets a view run under Safari's bars, for as long as it is mounted. `undefined` where there is
 * nothing to do: another browser, a view that is only part of the page, a page the window scrolls.
 */
export function runUnderBars(view: HTMLElement): (() => void) | undefined {
  if (!here()) return undefined;
  if (getBleed().bottom === 0 && scrollsWithout(view)) return undefined;
  if (!fillsWindow(view)) return undefined;
  if (holders++ === 0) release = start();
  return () => {
    if (--holders === 0) release();
  };
}
