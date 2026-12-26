/**
 * The soft keyboard, the way a native app sees it: a rectangle that takes the bottom of the screen,
 * and a page that ends above it.
 *
 * `installKeyboard()` (done for you by `<StackProvider>` in React) reads the visual viewport and writes
 * CSS variables on the root element, so a layout needs no JavaScript to follow the keyboard:
 *
 * - `--stack-keyboard`         px the page gives up at the bottom, set once where the browser draws the
 *                              move (see `./glide`), else animated like the keyboard
 * - `--stack-safe-bottom`      the home-indicator inset, going to 0 as the keyboard covers it. The
 *                              bottom `--stack-inset-bottom` of every page is built on this
 * - `html[data-stack-keyboard]` while it is up, `="bar"` when it is only the bar iOS shows for a hardware one,
 *                              `="leaving"` on its way down where the page follows it frame by frame
 * - `html[data-stack-tight]`   while it leaves less than 200px of the page
 * - `html[data-stack-gliding]` while the browser draws the move: the page is laid out down to the lower of its two ends,
 *                              and a bar slides over that, so what lies under the bar shows below it
 *
 * `StackView` and `SplitView` end their pages above the keyboard by themselves (`avoidKeyboard`).
 * A page without them gives its root `height: calc(100dvh - var(--stack-keyboard, 0px))` (see
 * `KEYBOARD_CSS`); everything inside lays itself out with flex as it always did. Sheets (`OverlayHost`) stand on the
 * keyboard through the same variable, a bar at the foot of a page rides up because its page got
 * shorter, and a focused field in a scroll area is brought above the keyboard.
 *
 * All of that is for iOS. Other browsers are asked to make the room themselves
 * (`interactive-widget=resizes-content`): the layout is then already smaller, the lift is 0, and the
 * browser scrolls to the field. Only the state is published there.
 */
import { caretLine, scrollToCaret } from "./caret";
import { isBusy, placesAgain, placesIn, showsThrough, slide, slidesBetween, wayInOf } from "./glide";
import {
  type ElementKind,
  dragDismisses,
  IOS_KEYBOARD_MOTION,
  insetInSteps,
  insetUnderKeyboard,
  isTap,
  keyboardOverlap,
  type KeyboardDirection,
  type KeyboardMotion,
  measureKeyboard,
  nextRest,
  panFor,
  restsAtEnd,
  revealDelta,
  takesKeyboard,
  tween,
} from "./logic";
import { standInFor } from "./stand-in";
import { getBleed, onIos, panWindow, windowPan } from "./window";

export interface KeyboardState {
  /** The keyboard is up, or rising. */
  readonly up: boolean;
  /** Its size, in CSS px. */
  readonly height: number;
  /** What the page gives up at the bottom: `height`, or 0 when the browser already resized the layout. */
  readonly lift: number;
}

const DOWN: KeyboardState = { up: false, height: 0, lift: 0 };
let state: KeyboardState = DOWN;
const listeners = new Set<() => void>();

function publish(next: KeyboardState): void {
  if (next.up === state.up && next.height === state.height && next.lift === state.lift) return;
  state = next;
  for (const l of listeners) l();
}

/** Calls `listener` when the keyboard goes up, comes down or changes size. Returns the unsubscribe. */
export function subscribeKeyboard(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Where the keyboard is now. */
export function getKeyboardState(): KeyboardState {
  return state;
}

/** Less than any keyboard, more than the bar iOS shows at the bottom for a hardware one. */
const LEAST_KEYS = 120;

/**
 * The person types on the screen. With a hardware keyboard this is false, also while iOS shows its bar
 * for it. For what a key means: Return is a new line where there is no comfortable Shift+Return.
 */
export function typesOnScreen(): boolean {
  return state.up && state.height >= LEAST_KEYS;
}

export interface KeyboardOptions {
  /** The element that gets the variables. Default `document.documentElement`. */
  readonly root?: HTMLElement | undefined;
  /** Override the motion of the page following the keyboard. Defaults to the platform's keyboard. */
  readonly motion?: Partial<Record<KeyboardDirection, KeyboardMotion>> | undefined;
  /** A drag down on the page lowers the keyboard (`scroll-dismisses-keyboard`). Default true. */
  readonly dismissOnDrag?: boolean | undefined;
  /** A tap on empty page lowers the keyboard. Default true. */
  readonly dismissOnTap?: boolean | undefined;
  /** Scroll the focused field above the keyboard. Default true. */
  readonly reveal?: boolean | undefined;
  /**
   * Who scrolls. `contained`: the page fits the window and scrolls inside its own areas (the
   * default for an app shell): the keyboard shrinks the page and the browser's own pan is undone.
   * `document`: the window itself scrolls (a long article, a plain form): the browser's pan and
   * scroll-into-view are left alone, only the variables are published. `auto` decides from whether
   * the document scrolls when the field is focused.
   */
  readonly scroll?: "contained" | "document" | "auto" | undefined;
  /** Keep scroll areas that rest at their end (a chat list) at their end as the page shrinks. Default true. */
  readonly stickToEnd?: boolean | undefined;
  /** A selector for the element that should shrink with the keyboard; adds the one CSS rule for it. */
  readonly fit?: string | undefined;
}

/** Elements that keep the keyboard up when tapped or dragged on. The controls below do so when tapped. */
export const KEEP_KEYBOARD_ATTRIBUTE = "data-stack-keep-keyboard";

/** A sheet that a finger drags down and away. */
const SHEET = "[data-stack-sheet]";

/** On a box of `avoidKeyboard` while the keyboard is there for a sheet over it, until it is gone, also once the sheet is. */
const BEHIND_ATTRIBUTE = "data-stack-behind";

/** What scrolls the text of one field as if it was that field: of an editor. */
const TEXT = "[data-stack-text]";

/** An area that stays where it is, whichever field in it has the focus. It may come and go as the area is scrolled. */
const STAY = "[data-stack-stay]";

const INTERACTIVE = `input, textarea, select, button, a[href], label, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="switch"], [${KEEP_KEYBOARD_ATTRIBUTE}]`;

function kindOf(el: Element | null): ElementKind | undefined {
  if (!(el instanceof HTMLElement)) return undefined;
  const field = el as Partial<HTMLInputElement>;
  return {
    tag: el.tagName,
    type: field.type,
    editable: el.isContentEditable,
    readOnly: field.readOnly,
    disabled: field.disabled,
    inputMode: el.inputMode,
  };
}

/** The element raises the soft keyboard while it has focus. */
export function isTextEntry(el: EventTarget | null): boolean {
  const kind = el instanceof Element ? kindOf(el) : undefined;
  return kind !== undefined && takesKeyboard(kind);
}

/** The frames that said that no field in them has the focus. */
const idle = new WeakSet<Element>();
/** The focus is in a frame. Whether a field there has it, only a keyboard that comes can tell, or the frame. */
const inFrame = (): boolean => document.activeElement instanceof HTMLIFrameElement && !idle.has(document.activeElement);
const lookers = new Set<() => void>();

/**
 * A field in the frame has got the focus, or lost it. The frame's page says so to this one, which cannot hear it and
 * would set off only once the keyboard has gone. One that says the one has to say the other.
 */
export function typingInFrame(frame: HTMLIFrameElement, typing: boolean): void {
  if (typing) idle.delete(frame);
  else idle.add(frame);
  for (const look of lookers) look();
}

const installed = new WeakSet<HTMLElement>();
/** Where a field is shown to iOS while it takes focus: px below the top, clear of any keyboard. */
const HELD_AT = 80;
/** With the arrows over the keyboard iOS looks for the field only some frames after the focus: 65 to 130 ms (27.3 simulator). */
const ARROWS_MS = 200;
/** A focus this soon after a finger or a key is theirs. The arrows are not the page's, which hears of no press. */
const PRESSED_MS = 300;
/** After a key that only types the page moves the focus at once, as from digit to digit of a code. An arrow comes later. */
const TYPED_MS = 50;
/** The height a tall field is shown to iOS with, about that of a line of text. */
const LOW = 44;
/** A smooth scroll to a field is over after this long. */
const SETTLE_MS = 500;
/** The caret moved this recently: a scroll that nobody made by hand is the browser going after it. */
const CARET_MS = 1000;
/** Without another scroll event for this long, a scroll is over. */
const QUIET_MS = 150;
/** How much of the field shows, in twentieths: each one more or less is told. */
const PARTS = Array.from({ length: 21 }, (_, i) => i / 20);
/** The share of the layout a phone's keyboard takes, bar above it included, until one has been seen. */
const LIKELY_SHARE = 0.47;
/** What the last keyboard took of the layout. */
let lastLift = 0;
/** Kept for the next time the page is opened, by the width: on its side a phone has another keyboard. */
const liftKey = (): string => `stack-keyboard ${window.innerWidth}`;
const keptLift = (): number => {
  try {
    return Number(localStorage.getItem(liftKey())) || 0;
  } catch {
    return 0; // no storage: it is a guess again
  }
};
const keepLift = (): void => {
  try {
    localStorage.setItem(liftKey(), String(lastLift));
  } catch {}
};
/** The middle of what the keyboard leaves of a layout this high. */
const middleOf = (height: number): number => (height - (lastLift || height * LIKELY_SHARE)) / 2;

/**
 * Where iOS wants the middle of a field that takes focus, in px below the top of the window: one that stands
 * there it does not pan to. For the page in a frame, which has to hold its fields there itself, as `hold` does
 * for those of this page. Undefined where nothing pans.
 */
export function fieldMiddle(): number | undefined {
  return onIos(navigator) ? middleOf(document.documentElement.clientHeight) : undefined;
}

/**
 * How long the frame takes that lays the page out for a move the browser draws, longer than any after it.
 * The move sets off that much later, or the first of it to be seen would be a jump.
 */
const SETUP_MS = 24;
/** The same when the field has lost the focus already: iOS holds that frame up (see `lower`). */
const SETUP_AFTER_BLUR_MS = 48;
/** iOS raises the keyboard for a field that gets the focus this soon after a tap, not for one that gets it later. */
const GESTURE_MS = 1000;
/** A finger that rests this long before it moves is after the text under it, not the keyboard. */
const HELD_MS = 500;
/** How far from the caret a finger still takes hold of it. */
const CARET_REACH = 24;
/** Less than this left above the keyboard, and the page has to give up more than room: a phone on its side. */
const TIGHT = 200;
/** Air between a field and the edges of what shows. */
const GAP = 16;

/**
 * Asks the browser to shrink the page for the keyboard, in the page's viewport tag. Not for iOS, which
 * shrinks it and pans the window as well. A page that says there what it wants keeps it.
 */
function askToResize(): () => void {
  const tag = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!tag || tag.content.includes("interactive-widget")) return () => {};
  const before = tag.content;
  tag.content = `${before}, interactive-widget=resizes-content`;
  return () => {
    tag.content = before;
  };
}

const reducedMotion = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The focused element, looking through shadow roots. */
function activeElement(): Element | null {
  let at = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  return at;
}

/** A sticky box at the edge it sticks to: scrolling its area does not move it. */
function isStuck(el: HTMLElement, style: CSSStyleDeclaration, area: HTMLElement): boolean {
  const box = el.getBoundingClientRect();
  const around = area.getBoundingClientRect();
  return (
    Math.abs(box.top - around.top - parseFloat(style.top)) <= 1 ||
    Math.abs(around.bottom - box.bottom - parseFloat(style.bottom)) <= 1
  );
}

/** Every scroll area that moves the element, innermost first, across shadow boundaries. */
export function scrollersOf(el: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  let sticky: { el: HTMLElement; style: CSSStyleDeclaration } | undefined;
  let at: Node | null = el;
  while (at && at !== document.body && at !== document.documentElement) {
    if (at instanceof ShadowRoot) {
      at = at.host;
      continue;
    }
    if (at instanceof HTMLElement) {
      const style = getComputedStyle(at);
      const scrolls = style.overflowY === "auto" || style.overflowY === "scroll";
      if (at !== el && scrolls) {
        const held = sticky && isStuck(sticky.el, sticky.style, at);
        if (!held && at.scrollHeight > at.clientHeight) found.push(at);
        sticky = undefined; // it sticks to the nearest area only
      }
      if (style.position === "fixed") break;
      if (style.position === "sticky") sticky = { el: at, style };
    }
    at = at.parentNode;
  }
  return found;
}

/** How far an area can still scroll towards its end. A reversed column counts back from 0 at the end. */
function roomBelow(area: HTMLElement): number {
  if (getComputedStyle(area).flexDirection === "column-reverse") return Math.max(0, -area.scrollTop);
  return Math.max(0, area.scrollHeight - area.clientHeight - area.scrollTop);
}

/** How far it can scroll towards its start. */
const roomAbove = (area: HTMLElement): number => Math.max(0, area.scrollHeight - area.clientHeight - roomBelow(area));

/**
 * How much of what an area shows between `top` and `bottom` lies under bars pinned inside it (a sticky
 * title bar, a sticky row of buttons). A bar the field itself is in covers nothing.
 */
function pinnedOver(
  area: HTMLElement,
  field: HTMLElement,
  top: number,
  bottom: number,
): { top: number; bottom: number } {
  const root = area.getRootNode() as Document | ShadowRoot;
  const box = area.getBoundingClientRect();
  const barAt = (y: number): DOMRect | undefined => {
    for (const hit of root.elementsFromPoint?.(box.left + box.width / 2, y) ?? [])
      for (let el: Element | null = hit; el && el !== area && area.contains(el); el = el.parentElement)
        if (getComputedStyle(el).position === "sticky" && !el.contains(field)) return el.getBoundingClientRect();
    return undefined;
  };
  const above = barAt(top + 1);
  const below = barAt(bottom - 1);
  // One that fills the area is not a bar.
  const share = (px: number): number => (px > 0 && px < (bottom - top) / 2 ? px : 0);
  return { top: share(above ? above.bottom - top : 0), bottom: share(below ? bottom - below.top : 0) };
}

/** Written on an element passed to `avoidKeyboard`: px of it that the keyboard covers now. */
const OVERLAP = "--stack-keyboard-overlap";
const LIFT = "--stack-keyboard";
const SAFE_BOTTOM = "--stack-safe-bottom";
interface Avoider {
  /** The room it makes now. */
  readonly given: () => number;
  readonly give: (px: number) => void;
  /** `--stack-keyboard` and `--stack-safe-bottom` for everything inside; undefined takes them away. */
  readonly inside: (vars: { readonly lift: number; readonly inset: number } | undefined) => void;
}
const avoiding = new Map<HTMLElement, Avoider>();
const roomMakers = new Set<() => void>();

/**
 * Keeps an element's content clear of the keyboard, like UIKit's keyboard layout guide: while the
 * keyboard is up the element carries `--stack-keyboard-overlap`, the part of it that is covered,
 * animated with the keyboard. Pad or shorten its content by that much:
 *
 *   padding-bottom: var(--stack-keyboard-overlap, 0px);   box-sizing: border-box;
 *
 * With `apply` the number goes to that function and no variable is written. Prefer it around a large
 * page: a variable is inherited, so each frame of it restyles everything inside the element. For the
 * same reason `--stack-keyboard` and `--stack-safe-bottom` then change in a step or three inside the
 * element (`insetInSteps`); outside (sheets, bars fixed to the window) they move by the frame.
 *
 * The element's own box must not depend on the number. Returns a function that stops it.
 * `StackView` and `SplitView` do this themselves.
 */
export function avoidKeyboard(element: HTMLElement, apply?: (px: number) => void): () => void {
  let given = 0;
  let held = "";
  const avoider: Avoider = {
    given: () => given,
    give(px) {
      const changed = px !== given;
      given = px;
      if (apply) {
        if (changed) apply(px);
        // An explicit 0 while the keyboard is up: the variable inherits, and an ancestor's is not this box's.
      } else if (px <= 0 && !state.up) element.style.removeProperty(OVERLAP);
      else element.style.setProperty(OVERLAP, `${px}px`);
    },
    inside(vars) {
      const next = vars ? `${vars.lift} ${vars.inset}` : "";
      if (!apply || next === held) return;
      held = next;
      if (!vars) {
        element.style.removeProperty(LIFT);
        element.style.removeProperty(SAFE_BOTTOM);
        return;
      }
      element.style.setProperty(LIFT, `${vars.lift}px`);
      element.style.setProperty(SAFE_BOTTOM, `${vars.inset}px`);
    },
  };
  avoiding.set(element, avoider);
  for (const run of roomMakers) run();
  return () => {
    avoiding.delete(element);
    avoider.inside(undefined);
    avoider.give(0);
    element.style.removeProperty(OVERLAP);
  };
}

/**
 * Marks a scroll area that should stay at its end, if it is there, as the keyboard comes and goes
 * (`PageScroll` has it). `="end"` is for one that lives at its end, a chat: it also goes there when
 * everything fitted before the keyboard took its room, where any other area shows its start. An area
 * with `flex-direction: column-reverse` holds its end by itself and needs none of this.
 */
export const END_ANCHOR_ATTRIBUTE = "data-stack-scroll";

export function installKeyboard(options: KeyboardOptions = {}): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {};
  const root = options.root ?? document.documentElement;
  const viewport = window.visualViewport;
  if (!viewport || installed.has(root)) return () => {};
  installed.add(root);

  const ios = onIos(navigator);
  const undoResize = ios ? undefined : askToResize();
  lastLift = ios ? keptLift() : 0;
  const motions: Record<KeyboardDirection, KeyboardMotion> = { ...IOS_KEYBOARD_MOTION, ...options.motion };

  // A probe in the layout viewport. `100dvh` is the layout's height: `innerHeight` follows the
  // visual viewport down on iOS. Its padding reads the device's bottom inset, which `env()` hides
  // from us as soon as we override `--stack-safe-bottom`.
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "position:fixed;left:0;top:0;width:0;height:100dvh;box-sizing:border-box;padding-bottom:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none";
  document.body.append(probe);
  const layoutHeight = (): number => probe.getBoundingClientRect().height;
  const insetNow = (): number => parseFloat(getComputedStyle(probe).paddingBottom) || 0;

  /** Not from `scale`: the page zoom of Safari's menu is in it as well, also at rest. */
  const pinched = (): boolean => Math.abs(document.documentElement.clientWidth / viewport.width - 1) > 0.01;
  /** With the page made smaller iOS zooms in on fields whose words are large enough otherwise. */
  let zoom = 1;
  const noteZoom = (): void => {
    if (!ios || pinched() || zoom === viewport.scale) return;
    zoom = viewport.scale;
    if (zoom < 0.99) root.style.setProperty("--stack-page-zoom", zoom.toFixed(3));
    else root.style.removeProperty("--stack-page-zoom");
  };

  let rest = { width: window.innerWidth, height: layoutHeight() };
  let restInset = insetNow();

  // ---- the animated lift ---------------------------------------------------------------------
  let shown = 0; // what is written now
  let from = 0;
  let to = 0;
  let peak = 0;
  let startedAt = 0;
  let motion: KeyboardMotion = motions.rise;
  let raf = 0;

  // Scroll areas resting at their end when a move begins stay there while it runs. An area that has
  // never scrolled is at its start, so the ones that have are all there is to look through; the
  // attribute adds those that were at their end before this was listening.
  const scrolled = new Set<HTMLElement>();
  const onScroll = (e: Event): void => {
    if (!(e.target instanceof HTMLElement) || isTextEntry(e.target) || scrolled.has(e.target)) return;
    // Those that left the page go here too: where no keyboard ever comes, `pin` never runs.
    for (const el of scrolled) if (!el.isConnected) scrolled.delete(el);
    scrolled.add(e.target);
  };
  if (options.stickToEnd !== false) document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  let pinned: HTMLElement[] = [];
  const pin = (): void => {
    pinned = [];
    if (options.stickToEnd === false || documentMode) return;
    for (const el of scrolled) if (!el.isConnected) scrolled.delete(el);
    const areas = new Set([...scrolled, ...document.querySelectorAll<HTMLElement>(`[${END_ANCHOR_ATTRIBUTE}]`)]);
    // The one under a finger goes where the finger takes it: the drag may be what put the keyboard away.
    const dragged = touch?.target;
    // A form at its end is not a chat: its last rows may stay behind, the field being typed in may not.
    const typing = field();
    const moving = new Set(typing ? scrollersOf(typing) : []);
    pinned = [...areas].filter(
      (el) =>
        !el.closest("[inert]") &&
        !(dragged instanceof Node && el.contains(dragged)) &&
        !moving.has(el) &&
        (restsAtEnd(el) || (el.getAttribute(END_ANCHOR_ATTRIBUTE) === "end" && el.scrollHeight <= el.clientHeight)),
    );
  };

  // Boxes behind a sheet when the keyboard came for a field in it (out of reach: `inert`, or `aria-hidden`
  // as most dialog libraries have it). They stay as they are, as in a native
  // app, until it is gone: joining in as the sheet closes would throw them up and let them down again.
  const behind = new Set<HTMLElement>();
  const setBehind = (el: HTMLElement, is: boolean): void => {
    if (is) behind.add(el);
    else behind.delete(el);
    el.toggleAttribute(BEHIND_ATTRIBUTE, is);
  };
  const stays = (el: HTMLElement): boolean => {
    if (!behind.has(el) && avoiding.get(el)?.given() === 0 && el.closest('[inert], [aria-hidden="true"]'))
      setBehind(el, true);
    if (behind.has(el) && el.contains(activeElement()) && field()) setBehind(el, false);
    return behind.has(el);
  };

  const makeRoom = (): void => {
    if (shown <= 0) {
      if (to <= 0) for (const el of behind) setBehind(el, false);
      for (const [el, { give, inside }] of avoiding) {
        give(0);
        // On its way up it is laid out without the keyboard, for a look, and keeps its own values meanwhile: were
        // they the root's, all that is in it would be restyled each time those change.
        inside(to <= 0 ? undefined : stays(el) ? { lift: 0, inset: restInset } : { lift: to, inset: 0 });
      }
      return;
    }
    // Outermost first: once an ancestor has made room, the boxes inside it may have none left to make.
    const boxes = [...avoiding]
      .filter(([el, { inside }]) => {
        if (!stays(el)) return true;
        inside({ lift: 0, inset: restInset });
        return false;
      })
      .sort(([a], [b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    // Not before those behind a sheet have an inset of their own: laid out with the sheet's, which is 0 above the
    // keyboard, a list in one of them gets shorter for that moment, and is no longer at its end.
    const height = boxes.length > 0 ? layoutHeight() : 0;
    const inset = insetInSteps(restInset, to > 0 ? 1 : shown / peak);
    for (const [el, { give, inside }] of boxes) {
      inside({ lift: to, inset });
      // iOS pans the page for a moment before the pan is undone; the box has not moved because of it.
      const bottom = el.getBoundingClientRect().bottom + windowPan();
      const overlap = keyboardOverlap({ bottom, layoutHeight: height, lift: shown });
      give(Math.round(overlap * 100) / 100);
    }
  };
  roomMakers.add(makeRoom);

  // How far the window is panned to show a field the page made no room for (`panFor`). It follows the
  // keyboard up, and goes back with it: by then the field may have lost the focus it is measured by.
  let panned = 0;
  let pannedFrom = 0;
  const pan = (): void => {
    if (documentMode) return;
    if (shown <= 0) panned = 0;
    else if (to <= 0) panned = Math.round((pannedFrom * shown) / from);
    else if (options.reveal !== false) {
      const el = field();
      if (!el || release) return; // while it is held near the top its place says nothing
      const box = partToShow(el, layoutHeight() - shown);
      const scrollable = scrollersOf(el).reduce((sum, a) => sum + roomBelow(a), 0);
      const up = windowPan();
      panned = panFor({
        top: box.top + up,
        bottom: box.bottom + up,
        layoutHeight: layoutHeight(),
        lift: shown,
        scrollable,
      });
    }
    holdPan();
  };
  const holdPan = (): void => {
    if (pinched()) return; // the window is the person's to move
    panWindow(panned, panned === 0 && viewport.offsetTop > 0);
  };

  let tight = false;
  /** Only the bar for a hardware keyboard: also as it goes, when the state has no height any more. */
  let isBar = false;
  /** Says that the keyboard is there, also where the browser makes the room and nothing is lifted. */
  const mark = (): void => {
    const there = state.up || shown > 0;
    const how = isBar ? "bar" : state.up ? "" : "leaving";
    if (!there) delete root.dataset["stackKeyboard"];
    else if (root.dataset["stackKeyboard"] !== how) root.dataset["stackKeyboard"] = how;
    root.toggleAttribute("data-stack-tight", there && tight);
  };

  const write = (value: number): void => {
    shown = value;
    if (value <= 0 && to <= 0) {
      root.style.removeProperty(LIFT);
      root.style.removeProperty(SAFE_BOTTOM);
      mark();
      makeRoom();
      for (const el of pinned) el.scrollTop = el.scrollHeight;
      if (panned > 0) pan();
      return;
    }
    root.style.setProperty(LIFT, `${Math.round(value * 100) / 100}px`);
    root.style.setProperty(
      SAFE_BOTTOM,
      `${Math.round(insetUnderKeyboard(restInset, peak > 0 ? value / peak : 1) * 100) / 100}px`,
    );
    mark();
    makeRoom();
    for (const el of pinned) el.scrollTop = el.scrollHeight;
    ride();
    pan();
  };

  const step = (now: number): void => {
    raf = 0;
    const t = tween(from, to, now - startedAt, motion);
    write(t.value);
    if (!t.done) raf = requestAnimationFrame(step);
    else if (to > 0) arrive();
  };
  const arrive = (): void => {
    const el = field();
    if (el) scrollToCaret(el, atStart);
    reveal(false);
    pan();
    watch();
  };

  const moveTo = (next: number): void => {
    if (next === to) return;
    pin();
    riding = [];
    from = flight ? tween(from, to, performance.now() - startedAt, motion).value : shown;
    pannedFrom = panned;
    to = next;
    // Once the keyboard has covered the bottom inset, one that grows covers it still.
    if (next > 0) peak = from > 0 && from >= peak ? Math.min(peak, next) : next;
    motion = next > from ? motions.rise : motions.fall;
    startedAt = performance.now() - (motion.lead ?? 0);
    cancelAnimationFrame(raf);
    raf = 0;
    watch();
    const still = reducedMotion() || motion.duration <= 0;
    if (still || !fly()) {
      drop();
      keepLayers([]);
      if (still) {
        write(next);
        if (next > 0) arrive();
      } else {
        raf = requestAnimationFrame(step);
        if (next > 0) reveal(true);
      }
    }
    movedAt = performance.now();
    if (ios && (next > 0 || !touch)) refuse(next > 0);
  };

  // ---- the same move, drawn by the browser ------------------------------------------------------
  // The page is laid out for the lower keyboard of the two while it moves: that one shows all that is
  // seen on the way. Going up it is laid out anew at the end, going down it is at once.
  interface Flight {
    readonly parts: readonly Animation[];
    /** Where areas are to be scrolled to once it has landed, and where they were as it began. */
    readonly areas: ReadonlyMap<HTMLElement, { readonly before: number; readonly after: number }>;
    /** Shows the caret again. iOS draws it where the field is laid out, not where it is on its way. */
    readonly showCaret: () => void;
  }
  let flight: Flight | undefined;
  /**
   * What moved with the keyboard goes back with it: it keeps its layer meanwhile, or the first frames of
   * the way back are spent on making one. By `opacity`, which unlike `transform` leaves a `fixed` box inside alone.
   */
  let layers = new Map<HTMLElement, string>();
  const keepLayers = (els: readonly HTMLElement[]): void => {
    for (const [el, before] of layers) if (!els.includes(el)) el.style.willChange = before;
    layers = new Map(els.map((el) => [el, layers.get(el) ?? el.style.willChange]));
    for (const el of els) el.style.willChange = "opacity";
  };
  const drop = (): void => {
    for (const part of flight?.parts ?? []) part.cancel();
    flight?.showCaret();
    flight = undefined;
    root.removeAttribute("data-stack-gliding");
  };
  const land = (): void => {
    const areas = flight?.areas ?? new Map();
    const scrolledBy = new Map([...areas].map(([area, at]) => [area, area.scrollTop - at.before]));
    write(to);
    for (const [area, at] of areas) {
      if (pinned.includes(area)) continue;
      area.scrollTop = at.after + (scrolledBy.get(area) ?? 0);
      ours.set(area, area.scrollTop);
    }
    drop();
    if (to <= 0) {
      keepLayers([]);
      return;
    }
    arrive();
  };
  /** Starts the move to `to`. `false`: not one for this, and the page is laid out as it is seen. */
  const fly = (): boolean => {
    // What moves in a frame is not ours to slide: the frame gets shorter with the keyboard, and its page follows.
    if (!ios || documentMode || forFrame || pannedFrom > 0 || typeof root.animate !== "function") return false;
    const height = layoutHeight();
    // Laid out for a keyboard that is up, a box ends that much higher than it can.
    const seen = placesIn(document.body, height - Math.max(shown, from, to) - shown - 1, height);
    drop();
    const typing = field();
    // A sheet that has just opened goes the rest of its way in with the keyboard, as one move. Of two at once iOS draws
    // each from another moment after the stop for the focus, and the sheet leaps back and forth.
    const wayIn = typing && to > from ? wayInOf(typing) : undefined;
    wayIn?.skip();
    const areas = new Map(
      (typing ? scrollersOf(typing) : []).map((area) => [area, { before: area.scrollTop, after: 0 }]),
    );
    const low = Math.min(shown, to);
    const hidden = [...behind]; // laid out without the keyboard, for a look, it would be forgotten
    write(low);
    const laid = placesAgain(seen);
    let end = laid;
    if (to > low) {
      write(to);
      reveal(false);
      end = placesAgain(seen);
      for (const [area, at] of areas) areas.set(area, { ...at, after: area.scrollTop });
      const moved = panned > 0;
      write(low);
      for (const [area, at] of areas) {
        area.scrollTop = at.before;
        ours.set(area, area.scrollTop);
      }
      if (moved) {
        wayIn?.goOn();
        write(from);
        return false;
      }
    } else {
      // Laid out for its end already: what they scroll from here on is by hand.
      for (const area of areas.keys()) areas.set(area, { before: area.scrollTop, after: area.scrollTop });
    }
    const slides = slidesBetween(seen, laid, end);
    const drawable = !isBusy(slides, wayIn?.animations ?? []) && !showsThrough(slides, laid, to > low ? end : seen);
    // Whoever draws it, it sets off from here: the look at the page took its time, and would be a jump at the start.
    const { duration, curve, lead = 0 } = motion;
    const wait = (to > 0 || leaving ? SETUP_MS : SETUP_AFTER_BLUR_MS) - lead;
    startedAt = performance.now() + wait;
    if (!drawable) {
      wayIn?.goOn();
      for (const el of hidden) setBehind(el, true);
      write(from); // a frame may be drawn before the first step
      return false;
    }
    for (const animation of wayIn?.animations ?? []) animation.finish();
    const parts = slide(slides, { duration, easing: `cubic-bezier(${curve.join()})`, wait });
    const caret = typing?.style.caretColor ?? "";
    if (typing) typing.style.caretColor = "transparent";
    const showCaret = (): void => {
      if (typing) typing.style.caretColor = caret;
    };
    const now: Flight = { parts, areas, showCaret };
    flight = now;
    root.toggleAttribute("data-stack-gliding", true);
    keepLayers(slides.map(({ el }) => el));
    void Promise.all(now.parts.map((part) => part.finished)).then(
      () => flight === now && land(),
      () => {}, // cancelled
    );
    return true;
  };

  // ---- the focused field ---------------------------------------------------------------------
  const field = (): HTMLElement | undefined => {
    const active = activeElement();
    return active instanceof HTMLElement && isTextEntry(active) ? active : undefined;
  };

  // Does the window scroll, or does the page fit it and scroll inside? Read while no keyboard is up.
  const pageScrolls = (): boolean => {
    if (getBleed().bottom > 0) return false; // taller than the window, but held still in it
    const doc = document.scrollingElement ?? document.documentElement;
    // On an iPhone's home screen the window can be higher than what `clientHeight` says (navigation/README.md).
    return doc.scrollHeight > Math.max(doc.clientHeight, layoutHeight()) + 1;
  };
  let documentMode = options.scroll === "document" || (options.scroll !== "contained" && pageScrolls());
  // The one CSS rule that makes a page shrink with the keyboard, for an app that names its root.
  const fitStyle = options.fit ? document.createElement("style") : undefined;
  if (fitStyle) {
    fitStyle.textContent = `${options.fit} { height: calc(100dvh - var(--stack-keyboard, 0px)); }`;
    document.head.append(fitStyle);
  }
  const refreshMode = (): void => {
    if (options.scroll === undefined || options.scroll === "auto") documentMode = pageScrolls();
  };

  /**
   * The field with its label if there is room for both, else the field, else the line being typed. The box of both
   * comes first also because it stands still: a field that glides to a new place in it is seen where it was.
   */
  const partToShow = (el: HTMLElement, room: number): { top: number; bottom: number } => {
    const mine = el.getBoundingClientRect();
    const both = el.closest("[data-field]")?.getBoundingClientRect() ?? mine;
    if (both.bottom - both.top < room) return both;
    if (mine.bottom - mine.top < room) return mine;
    return caretLine(el, atStart) ?? mine;
  };

  /**
   * How far an area has to scroll to show the field once the keyboard takes `lift`. `coming`: how far
   * areas inside it are already on their way to move the field up.
   */
  const hiddenBy = (scroller: HTMLElement, el: HTMLElement, lift: number, coming = 0): number => {
    const box = scroller.getBoundingClientRect();
    const height = layoutHeight();
    const style = getComputedStyle(scroller);
    const padTop = parseFloat(style.scrollPaddingTop) || 0;
    const padBottom = parseFloat(style.scrollPaddingBottom) || 0;
    // Only what is in the window can be read: a page may run past it, under the browser's bars.
    const top = Math.max(box.top, 0);
    const pinned = pinnedOver(scroller, el, top, Math.min(box.bottom, height - shown));
    const areaTop = Math.max(box.top + padTop, top + pinned.top);
    // The area ends higher once the page has given up the lift: judge by where it will end. One that
    // the keyboard does not reach keeps its place.
    const shrink = box.bottom > height - lift ? Math.max(0, lift - shown) : 0;
    const areaBottom = Math.min(box.bottom - shrink - padBottom, height - lift) - pinned.bottom;
    const part = partToShow(el, areaBottom - areaTop - 2 * GAP);
    return revealDelta({ top: part.top - coming, bottom: part.bottom - coming, areaTop, areaBottom, gap: GAP });
  };

  const gliding = new Set<HTMLElement>();
  /** Where this last put each area, to tell its own scrolls from others'. */
  const ours = new WeakMap<HTMLElement, number>();
  function reveal(smooth: boolean): void {
    if (options.reveal === false || documentMode) return;
    const el = field();
    if (!el || el.closest(STAY)) return;
    // A scroll still under way was for where things stood before; it would carry this field along.
    for (const area of gliding) {
      const at = area.scrollTop;
      area.scrollTop = at;
    }
    gliding.clear();
    const glide = smooth && !reducedMotion();
    let coming = 0;
    let later = false;
    // Inner area first; what each one does moves the field for the next.
    for (const scroller of scrollersOf(el)) {
      const delta = hiddenBy(scroller, el, to, coming);
      if (delta === 0) continue;
      // Near its end an area has no room to scroll until the page has shrunk; the ones around it wait for it.
      later ||= smooth && shown < to && delta > roomBelow(scroller);
      if (later) {
        riding.push(scroller);
        continue;
      }
      if (glide) {
        coming += Math.max(-roomAbove(scroller), Math.min(roomBelow(scroller), delta));
        gliding.add(scroller);
      }
      scroller.scrollBy({ top: delta, behavior: glide ? "smooth" : "instant" });
      ours.set(scroller, scroller.scrollTop);
    }
  }

  // Areas that gain the room to show the field only as the page shrinks: there it goes up on the keyboard's edge.
  let riding: HTMLElement[] = [];
  function ride(): void {
    const el = field();
    if (!el) return;
    for (const scroller of riding) {
      const delta = hiddenBy(scroller, el, shown);
      if (delta > 0) scroller.scrollBy({ top: delta, behavior: "instant" });
    }
  }

  // ---- keeping it in view --------------------------------------------------------------------
  // Typing is not all that takes the caret out of view: the space bar held down moves it, a selection is
  // dragged, a message appears above the field, a picture loads.
  let movedAt = Number.NEGATIVE_INFINITY;
  let caretAt = Number.NEGATIVE_INFINITY;
  let settle: ReturnType<typeof setTimeout> | undefined;
  /** The person has scrolled away from the field: it stays where they left it until they come back to it. */
  let leftAlone = false;
  /** The caret moved under a finger: the page must not, before the finger is up. */
  let owed = false;
  /** Of a selection, the end being moved is the first one. */
  let atStart = false;
  const keepInView = (): void => {
    if (to <= 0 || raf || flight || release || leftAlone) return; // `step` shows it again when the keyboard is up
    if (touch) {
      owed = true;
      return;
    }
    clearTimeout(settle);
    // A scroll to the field is still under way: it is not to be cut short, only to be checked after.
    const wait = movedAt + SETTLE_MS - performance.now();
    if (wait > 0) {
      settle = setTimeout(keepInView, wait);
      return;
    }
    reveal(false);
    pan();
  };

  /**
   * Something scrolled what the field is in. iOS does so by itself after a caret moved to the edge, further
   * than it has to and without a word: once it is done the caret is brought back. Any other scroll is the
   * person's (a finger, a trackpad, VoiceOver) or the app's, and is let be.
   */
  let chasing = false;
  const onAreaScroll = (e: Event): void => {
    const el = field();
    const area = e.target;
    if (
      !el ||
      to <= 0 ||
      raf ||
      flight ||
      release ||
      !(area instanceof HTMLElement) ||
      area === el ||
      !area.contains(el)
    )
      return;
    if (ours.get(area) === area.scrollTop) return;
    const now = performance.now();
    if (touch) leftAlone = true;
    else if (now < movedAt + SETTLE_MS) keepInView();
    else if (chasing || now < caretAt + CARET_MS) {
      chasing = true;
      clearTimeout(settle);
      settle = setTimeout(() => {
        chasing = false;
        keepInView();
      }, QUIET_MS);
    } else leftAlone = true;
  };

  let ends: { el: HTMLElement; start: number; end: number } | undefined;
  const onSelection = (): void => {
    const el = field();
    if (!el || to <= 0) return;
    if (touch) touch.text = true;
    caretAt = performance.now();
    if (el instanceof HTMLTextAreaElement) {
      const next = { el, start: el.selectionStart, end: el.selectionEnd };
      if (ends?.el === el && ends.start === next.start && ends.end === next.end) return;
      atStart = ends?.el === el && ends.end === next.end && ends.start !== next.start;
      ends = next;
    }
    leftAlone = false;
    keepInView();
  };

  // Tells when less of the field shows than before, whatever the reason. The keyboard is not part of
  // what the browser takes for hidden, so it is cut off by hand.
  let seen: IntersectionObserver | undefined;
  const watch = (): void => {
    seen?.disconnect();
    seen = undefined;
    const el = field();
    if (!el || to <= 0 || documentMode || options.reveal === false || typeof IntersectionObserver === "undefined")
      return;
    seen = new IntersectionObserver(keepInView, { rootMargin: `0px 0px ${-Math.round(to)}px 0px`, threshold: PARTS });
    seen.observe(el);
  };

  // ---- reading the viewport ------------------------------------------------------------------
  /** The field that has the focus and no keyboard: it kept it as the keyboard left, or got it from code. */
  let left: HTMLElement | undefined;
  /** The keyboard came for a field in a frame. */
  let forFrame = false;
  const sync = (): void => {
    frame = 0;
    // A move that starts now is measured from where the field really is. One a copy stands in for waits for iOS.
    if (!(standing && standing === field())) release?.();
    if (leaving) return;
    const typing = field() !== undefined;
    const editing = typing || inFrame();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest("[inert]")) active.blur();
    rest = nextRest(rest, { width: window.innerWidth, height: layoutHeight() }, typing || to > 0);
    if (!typing && to === 0) restInset = insetNow();
    noteZoom();
    const frameNow = measureKeyboard({
      editing,
      pinched: pinched(),
      layoutHeight: layoutHeight(),
      restHeight: rest.height,
      visual: viewport,
    });
    if (frameNow) {
      tight = layoutHeight() - frameNow.lift < TIGHT;
      isBar = frameNow.height < LEAST_KEYS;
      forFrame = !typing;
      if (frameNow.lift > 0 && frameNow.lift !== lastLift) {
        lastLift = frameNow.lift;
        if (ios && !isBar) keepLift();
      }
      // iOS pans the page to the field; the layout makes room, so undo the pan, down to what the
      // field still needs. A page that scrolls the window itself keeps the browser's own pan.
      if (!documentMode) holdPan();
      publish({ up: true, height: frameNow.height, lift: frameNow.lift });
      moveTo(documentMode ? 0 : frameNow.lift);
    } else if (!editing) {
      publish(DOWN);
      moveTo(0);
    } else if (state.up && pinched()) {
      // With the keyboard up: the viewport says nothing about the keyboard now. Keep what we have.
    } else if (state.up) {
      // Android's back button, the iPad's hide-keyboard key, a keyboard pinched to float, or a hardware one connected: they look
      // the same, the viewport is back in one step and the field keeps the focus. It must: with the last
      // two the person is still typing.
      publish(DOWN);
      moveTo(0);
      if (ios) left = field();
    }
    // editing, but no frame yet: the keyboard is on its way; keep what we have.
    mark();
  };

  let frame = 0;
  const queue = (): void => {
    if (!frame) frame = requestAnimationFrame(sync);
  };
  const syncNow = (): void => {
    release?.();
    cancelAnimationFrame(frame);
    sync();
  };
  lookers.add(syncNow);

  /**
   * iOS decides while a field takes focus how far it will pan the page to it, from where the field
   * stands at that moment. The page is about to make room itself, so a pan on top of that carries the
   * field up and drops it again. For the length of the focus event the field is therefore shown near
   * the top, where nothing has to move for it, and is back in place before a frame is drawn.
   *
   * What iOS really wants is the field in the middle of what the keyboard leaves. Near the top it cannot
   * have that, a window at its start does not scroll up. One that runs under the bars has room above, so
   * there the field is shown in that middle. The keyboard's size is a guess the first time; being off by
   * some px moves the window by half of that, for the moment until `holdPan`. A window that iOS has moved
   * up takes the `position: fixed` boxes along, and they stay there until the keyboard is gone.
   *
   * The arrows over the keyboard tell of nothing but the focus, and iOS looks at the field later: it is held
   * for that long, with a copy in its place (`standInFor`).
   */
  let release: (() => void) | undefined;
  /** The field that a copy stands in for. */
  let standing: HTMLElement | undefined;
  const hold = (el: HTMLElement): boolean => {
    release?.();
    const box = el.getBoundingClientRect();
    const middle = getBleed().bottom > 0;
    const at = middle ? middleOf(layoutHeight()) - box.height / 2 : HELD_AT;
    const by = Math.round(at - box.top);
    if (middle ? by === 0 : by >= 0 && box.top >= 0) return false;
    const byArrow = to > 0 && performance.now() - pressedAt > pressedFor;
    // On its way into view at once, from where it really is.
    if (byArrow) follow();
    const { transform, transition } = el.style;
    el.style.transition = "none";
    // A tall field has no middle iOS would settle for: it is shown as a low one, around the same middle.
    const low = middle && box.height > LOW ? ` scaleY(${LOW / box.height})` : "";
    const leave = byArrow ? standInFor(el) : undefined;
    if (leave) standing = el;
    el.style.transform = `translateY(${by}px)${low}`;
    // Whichever is first: a frame may be due before the timer, and would show the field up there.
    const timer = setTimeout(() => release?.(), leave ? ARROWS_MS : 0);
    // What it is in may be scrolling: it stays where it is held all the same.
    let held = by;
    const keep = (): void => {
      if (standing !== el) return;
      const { top, height } = el.getBoundingClientRect();
      held += Math.round(at + box.height / 2 - (top + height / 2));
      el.style.transform = `translateY(${held}px)${low}`;
      drawing = requestAnimationFrame(keep);
    };
    let drawing = requestAnimationFrame(leave ? keep : () => release?.());
    release = () => {
      release = standing = undefined;
      clearTimeout(timer);
      cancelAnimationFrame(drawing);
      leave?.();
      el.style.transform = transform;
      void el.offsetHeight; // back in place before its own transition applies again, or it would glide
      el.style.transition = transition;
      if (to <= 0) return;
      if (!leave) follow();
      else {
        pan();
        watch();
      }
    };
    return true;
  };
  /** Another field while the keyboard is up: nothing else will bring it into view now. */
  const follow = (): void => {
    if (behind.size > 0) makeRoom(); // it may be on the page that was behind a sheet until now
    riding = [];
    leftAlone = atStart = false;
    reveal(true);
    pan();
    movedAt = performance.now();
    watch();
  };

  const onFocus = (e: FocusEvent): void => {
    if (e.type === "focusin") {
      if (to === 0) refreshMode();
      const el = field();
      leftAlone = atStart = false;
      if (ios && to === 0 && performance.now() - pressedAt > GESTURE_MS) left = el;
      if (el && !(ios && !documentMode && hold(el)) && to > 0) follow();
    }
    queue();
  };
  const onWindowScroll = (): void => {
    if (!documentMode && to > 0) holdPan();
  };
  const onInput = (e: Event): void => {
    if (e.target !== document.activeElement || to <= 0) return;
    release?.();
    leftAlone = atStart = false;
    caretAt = performance.now();
    reveal(false); // the field may have grown a line
    pan();
  };

  // ---- dismissing ----------------------------------------------------------------------------
  /** The field that is to lose the focus as soon as the page is on its way down. */
  let leaving: HTMLElement | undefined;
  const lower = (): void => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || !(isTextEntry(el) || inFrame()) || leaving) return;
    if (!ios || documentMode || to <= 0) {
      el.blur();
      return;
    }
    // iOS holds up the frame after a field has lost the focus, by up to 90 ms, and the page would set off
    // that much behind the keyboard. So it goes first, and the field is let go of once that frame is out.
    leaving = el;
    publish(DOWN);
    moveTo(0);
    requestAnimationFrame(() =>
      setTimeout(() => {
        const at = leaving;
        leaving = undefined;
        if (!at) return; // uninstalled
        if (at === document.activeElement) at.blur();
        queue();
      }),
    );
  };
  const keeps = (target: EventTarget | null): boolean =>
    target instanceof Element && target.closest(INTERACTIVE) !== null;

  /** The touch under way. `text`: it scrolls the text it is on, or selects in it. `fired`: what it does is settled. */
  let touch:
    | {
        readonly x: number;
        readonly y: number;
        readonly at: number;
        readonly target: EventTarget | null;
        text: boolean;
        fired: boolean;
        /** It would drag the window. Not known before it has moved. */
        holds?: boolean;
      }
    | undefined;
  /**
   * Whether a drag belongs to what it started on and not to the page. A field is dragged on to scroll it,
   * to select in it and to move its caret; anywhere else a drag down from it is one like any other, and the
   * composer of a chat is where a person starts it. iOS tells of a caret it moved only once the finger is
   * up, so that one is known by where it began.
   */
  const dragKept = (from: NonNullable<typeof touch>): boolean => {
    const target = from.target;
    if (!(target instanceof Element)) return false;
    if (target.closest(`select, [${KEEP_KEYBOARD_ATTRIBUTE}]`)) return true;
    const el = field();
    if (!el?.contains(target)) return false;
    if (from.text || performance.now() - from.at > HELD_MS) return true;
    // With no text after it the caret has nowhere to go down to.
    if (el instanceof HTMLInputElement) return false;
    if (el instanceof HTMLTextAreaElement && el.selectionEnd === el.value.length) return false;
    const caret = caretLine(el);
    return (
      caret !== undefined &&
      Math.abs(from.x - caret.left) <= CARET_REACH &&
      from.y >= caret.top - CARET_REACH &&
      from.y <= caret.bottom + CARET_REACH
    );
  };
  /**
   * Whether a drag down takes a sheet along. The keyboard stays for it, and goes when the sheet does: gone at once it
   * would pull the sheet from under the finger. Where something in the sheet is scrolled, that is what the drag moves.
   */
  const dragsSheet = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    const sheet = target.closest(SHEET);
    if (!sheet) return false;
    for (let at: Element | null = target; at && at !== sheet; at = at.parentElement) if (at.scrollTop > 0) return false;
    return true;
  };
  /** Something under the finger scrolls, or is a control that is dragged. */
  const scrollsUnder = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    if (target.closest('input[type="range"], [role="slider"]')) return true;
    for (let at: Element | null = target; at && at !== document.body; at = at.parentElement) {
      if (at.scrollHeight <= at.clientHeight + 1 && at.scrollWidth <= at.clientWidth + 1) continue;
      if (/auto|scroll/.test(`${getComputedStyle(at).overflowX} ${getComputedStyle(at).overflowY}`)) return true;
    }
    return false;
  };
  /** The field has text selected (its handles are dragged) or is scrolled down (a drag scrolls it back up). */
  const holdsText = (el: HTMLElement): boolean =>
    el.scrollTop > 0 ||
    (el.closest(TEXT)?.scrollTop ?? 0) > 0 ||
    (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
      ? el.selectionStart !== el.selectionEnd
      : document.getSelection()?.isCollapsed === false);
  const onTouchStart = (e: TouchEvent): void => {
    const t = e.touches[0];
    const el = field();
    const text = el !== undefined && e.target instanceof Node && el.contains(e.target) && holdsText(el);
    touch =
      t && e.touches.length === 1
        ? { x: t.clientX, y: t.clientY, at: performance.now(), target: e.target, text, fired: false }
        : undefined;
    pinned = pinned.filter((el) => !(e.target instanceof Node && el.contains(e.target)));
  };
  const onTouchMove = (e: TouchEvent): void => {
    const t = e.touches[0];
    if (!touch || touch.fired || !t || to <= 0 || options.dismissOnDrag === false) return;
    if (dragDismisses({ dx: t.clientX - touch.x, dy: t.clientY - touch.y })) {
      touch.fired = true;
      if (!dragKept(touch) && !dragsSheet(touch.target)) lower();
    }
  };
  /**
   * With the keyboard up iOS lets a finger drag the window itself wherever nothing under it scrolls: the
   * title bar comes along, and trembles as the window is put back. Heard only while the keyboard is up,
   * as a listener that may refuse makes every scroll wait for it.
   */
  const onWindowDrag = (e: TouchEvent): void => {
    const t = e.touches[0];
    if (!touch || !t || e.touches.length !== 1 || !e.cancelable || documentMode) return;
    if (pinched()) return;
    if (touch.holds === undefined) {
      if (Math.hypot(t.clientX - touch.x, t.clientY - touch.y) < 3) return; // still a tap
      touch.holds = !scrollsUnder(touch.target) && !dragKept(touch);
    }
    if (touch.holds) e.preventDefault();
  };
  let refusing = false;
  const refuse = (on: boolean): void => {
    if (on === refusing) return;
    refusing = on;
    if (on) document.addEventListener("touchmove", onWindowDrag, { passive: false });
    else document.removeEventListener("touchmove", onWindowDrag);
  };
  const onTouchEnd = (e: TouchEvent): void => {
    if (e.touches.length > 0) return;
    touch = undefined;
    if (to <= 0) refuse(false); // the drag that put the keyboard away was still held
    if (!owed) return;
    owed = leftAlone = false;
    keepInView();
  };
  let tap: { x: number; y: number; id: number; target: EventTarget | null } | undefined;
  /** The last thing the person did, by finger or key. */
  let pressedAt = Number.NEGATIVE_INFINITY;
  /** How long after it a focus is still taken for its doing. */
  let pressedFor = PRESSED_MS;
  const onPress = (): void => {
    pressedAt = performance.now();
    pressedFor = PRESSED_MS;
    release?.();
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    onPress();
    if (e.key !== "Tab" && e.key !== "Enter") pressedFor = TYPED_MS;
  };
  const onPointerDown = (e: PointerEvent): void => {
    onPress();
    // A tap on a field that still has the focus raises the keyboard with no `focusin`, and iOS pans the
    // page (see `hold`). Without the focus, the same tap is a focus like any other.
    if (left && to === 0 && e.target instanceof Node && left.contains(e.target)) left.blur();
    left = undefined;
    tap =
      e.pointerType === "touch" && to > 0
        ? { x: e.clientX, y: e.clientY, id: e.pointerId, target: e.target }
        : undefined;
  };
  const onPointerUp = (e: PointerEvent): void => {
    const start = tap;
    tap = undefined;
    if (!start || start.id !== e.pointerId || options.dismissOnTap === false || keeps(start.target)) return;
    if (isTap({ dx: e.clientX - start.x, dy: e.clientY - start.y })) lower();
  };

  // A page that goes inert (it is no longer the top of the stack) cannot keep the keyboard.
  const inertWatch = new MutationObserver(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest("[inert]")) active.blur();
  });
  inertWatch.observe(root.ownerDocument.body, { attributes: true, attributeFilter: ["inert"], subtree: true });

  viewport.addEventListener("resize", syncNow);
  viewport.addEventListener("scroll", syncNow);
  document.addEventListener("focusin", onFocus);
  document.addEventListener("focusout", onFocus);
  document.addEventListener("input", onInput);
  document.addEventListener("selectionchange", onSelection);
  document.addEventListener("scroll", onAreaScroll, { capture: true, passive: true });
  window.addEventListener("scroll", onWindowScroll, { passive: true });
  window.addEventListener("resize", queue);
  document.addEventListener("touchstart", onTouchStart, { passive: true });
  document.addEventListener("touchmove", onTouchMove, { passive: true });
  document.addEventListener("touchend", onTouchEnd, { passive: true });
  document.addEventListener("touchcancel", onTouchEnd, { passive: true });
  document.addEventListener("keydown", onKeyDown, { capture: true, passive: true });
  document.addEventListener("pointerdown", onPointerDown, { passive: true });
  document.addEventListener("pointerup", onPointerUp, { passive: true });
  queue();

  return () => {
    cancelAnimationFrame(raf);
    cancelAnimationFrame(frame);
    drop();
    keepLayers([]);
    refuse(false);
    leaving = undefined;
    release?.();
    inertWatch.disconnect();
    viewport.removeEventListener("resize", syncNow);
    viewport.removeEventListener("scroll", syncNow);
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener("focusout", onFocus);
    document.removeEventListener("input", onInput);
    document.removeEventListener("selectionchange", onSelection);
    document.removeEventListener("scroll", onAreaScroll, { capture: true });
    clearTimeout(settle);
    seen?.disconnect();
    window.removeEventListener("scroll", onWindowScroll);
    window.removeEventListener("resize", queue);
    document.removeEventListener("touchstart", onTouchStart);
    document.removeEventListener("touchmove", onTouchMove);
    document.removeEventListener("touchend", onTouchEnd);
    document.removeEventListener("touchcancel", onTouchEnd);
    document.removeEventListener("keydown", onKeyDown, { capture: true });
    document.removeEventListener("pointerdown", onPointerDown);
    document.removeEventListener("pointerup", onPointerUp);
    undoResize?.();
    publish(DOWN);
    to = 0;
    write(0);
    root.style.removeProperty("--stack-page-zoom");
    roomMakers.delete(makeRoom);
    lookers.delete(syncNow);
    document.removeEventListener("scroll", onScroll, { capture: true });
    probe.remove();
    fitStyle?.remove();
    installed.delete(root);
  };
}

/** For anything fixed to the bottom of the window (it sits in the layout viewport, under the keyboard). */
export const KEYBOARD_OFFSET = "var(--stack-keyboard, 0px)";

/**
 * The CSS a page needs next to the variables. 16px is the smallest text iOS will focus without
 * zooming the page in; `text-size-adjust` stops it enlarging text after a rotation. The last rule is
 * for a page without `StackView` / `SplitView`; with one it does no harm, the room is made once.
 */
export const KEYBOARD_CSS = `
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
input, textarea, select, [contenteditable]:not([contenteditable="false"]) { font-size: max(16px / var(--stack-page-zoom, 1), 1em); }
#root { height: calc(100dvh - var(--stack-keyboard, 0px)); }
`;
