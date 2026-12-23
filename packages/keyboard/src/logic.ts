/**
 * The arithmetic of the on-screen keyboard. No DOM, so it runs under `bun test`; the DOM side
 * (`./controller.ts`) only reads numbers off the page, hands them to these functions and
 * writes the answers back as CSS variables.
 *
 * Vocabulary, all in CSS pixels:
 * - `layoutHeight`  the height of the layout viewport (a `100dvh` probe, never `innerHeight`,
 *   which on iOS follows the visual viewport down while the keyboard rises).
 * - `restHeight`    the layout height when no keyboard was up (kept per window width).
 * - `visual`        `visualViewport`: what the user can see. iOS Safari never resizes the layout
 *   for the keyboard: the visual viewport shrinks and the browser pans it (`offsetTop`) until the
 *   focused field shows.
 * - `lift`          how much of the layout's bottom the page must give up to end on the visible
 *   area: the number written as `--stack-keyboard`. It is 0 when the browser already resized the
 *   layout (`interactive-widget=resizes-content`).
 * - `height`        the size the keyboard takes from the screen.
 */

interface VisualViewportMetrics {
  readonly height: number;
  readonly offsetTop: number;
}

export interface KeyboardInput {
  /** A text field has focus. Without it a shrunken viewport is a toolbar or a zoom, not a keyboard. */
  readonly editing: boolean;
  /** The person has zoomed in with two fingers. */
  readonly pinched: boolean;
  readonly layoutHeight: number;
  readonly restHeight: number;
  readonly visual: VisualViewportMetrics;
  /** The smallest change that counts as a keyboard. Default 24. */
  readonly least?: number | undefined;
}

export interface KeyboardFrame {
  readonly height: number;
  readonly lift: number;
  /** How far the browser panned the visual viewport; the DOM side undoes it. */
  readonly pan: number;
}

const LEAST = 24;

/** The keyboard as the page sees it now, or `null` when there is none (or it cannot be told). */
export function measureKeyboard(input: KeyboardInput): KeyboardFrame | null {
  const { editing, pinched, layoutHeight, restHeight, visual } = input;
  // A pinch zoom shrinks the visual viewport too; it is not a keyboard.
  if (!editing || pinched) return null;
  const least = input.least ?? LEAST;
  const rest = Math.max(restHeight, layoutHeight);
  const height = Math.round(rest - visual.height);
  if (height < least) return null;
  return {
    height,
    lift: Math.max(0, Math.round(layoutHeight - visual.height)),
    pan: Math.max(0, Math.round(visual.offsetTop)),
  };
}

/**
 * The layout height of a window with no keyboard. Taken while nothing is being edited, and again
 * whenever the width changes (a rotation); while the keyboard is up it may only grow (a toolbar
 * that folds away), never follow the layout down.
 */
export function nextRest(
  rest: { readonly width: number; readonly height: number },
  now: { readonly width: number; readonly height: number },
  editingOrUp: boolean,
): { readonly width: number; readonly height: number } {
  if (!editingOrUp || now.width !== rest.width) return now;
  return now.height > rest.height ? now : rest;
}

/** The bottom safe-area inset while the keyboard rises: the keyboard covers the home indicator. */
export function insetUnderKeyboard(deviceInset: number, progress: number): number {
  return Math.max(0, deviceInset * (1 - clamp01(progress)));
}

/**
 * The same inset in three steps, for a page that would be restyled by every change of it. They fall
 * in the middle of the way down, where the page moves by more than a step from one to the next: a
 * bar that stands on the inset keeps going down. On the way up it is gone at once (`progress` 1).
 */
export function insetInSteps(deviceInset: number, progress: number): number {
  const steps = progress > 2 / 3 ? 0 : progress > 1 / 2 ? 1 : progress > 1 / 3 ? 2 : 3;
  return Math.round((deviceInset * steps * 100) / 3) / 100;
}

export interface RevealInput {
  /** The field (or its caret line, or a `data-field` block) on screen. */
  readonly top: number;
  readonly bottom: number;
  /** The visible part of its scroll area once the keyboard is up. */
  readonly areaTop: number;
  readonly areaBottom: number;
  /** Air to keep between the field and the edge. Default 12. */
  readonly gap?: number | undefined;
}

/**
 * How far to scroll so that a field shows above the keyboard with a gap: the least movement, as a
 * native scroll view does. Positive scrolls the content up (the field was below). When the field
 * is taller than the area it shows its top, never its bottom.
 */
export function revealDelta(input: RevealInput): number {
  const gap = input.gap ?? 12;
  const room = input.areaBottom - input.areaTop - 2 * gap;
  if (input.bottom - input.top >= room) return Math.round(input.top - (input.areaTop + gap));
  if (input.bottom > input.areaBottom - gap) return Math.round(input.bottom - (input.areaBottom - gap));
  if (input.top < input.areaTop + gap) return Math.round(input.top - (input.areaTop + gap));
  return 0;
}

// ---- motion ---------------------------------------------------------------------------------

export type CubicBezier = readonly [number, number, number, number];
export type KeyboardDirection = "rise" | "fall";
export interface KeyboardMotion {
  /** Milliseconds. */
  readonly duration: number;
  readonly curve: CubicBezier;
  /**
   * How far into its own move the keyboard is by the time a page can draw its first frame of it.
   * The page starts there, or it would trail by that much all the way. Default 0.
   */
  readonly lead?: number | undefined;
}

/**
 * How the iOS keyboard moves, fitted to the iOS 27 simulator (it rises as a critically damped
 * spring and settles within 400 ms; it leaves in 250 ms) and kept as cubic Béziers so the page
 * can follow without a spring solver.
 */
export const IOS_KEYBOARD_MOTION: Readonly<Record<KeyboardDirection, KeyboardMotion>> = {
  // The lead was read off recordings of an iPhone and an iPad (iOS 27): two frames from event to pixels.
  rise: { duration: 400, curve: [0.38, 0.95, 0.2, 0.98], lead: 32 },
  // None on the way down: nothing hides the page's first frame there, and a lead shows as a jump. It sets
  // off as softly as the keyboard does, or what stands on the keyboard would sink into it.
  fall: { duration: 225, curve: [0.35, 0.12, 0.45, 1] },
};

/** `cubic-bezier()` as a function of time: x in 0..1 to progress in 0..1 (it may overshoot). */
export function cubicBezier([x1, y1, x2, y2]: CubicBezier): (t: number) => number {
  const sample = (a: number, b: number, c: number, t: number): number => ((a * t + b) * t + c) * t;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const slope = (t: number): number => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sample(ax, bx, cx, t) - x;
      if (Math.abs(err) < 1e-6) return sample(ay, by, cy, t);
      const d = slope(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 24; i++) {
      const v = sample(ax, bx, cx, t);
      if (Math.abs(v - x) < 1e-6) break;
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sample(ay, by, cy, t);
  };
}

/** The animated value `elapsed` ms into a move from `from` to `to`, and whether it has arrived. */
export function tween(
  from: number,
  to: number,
  elapsed: number,
  motion: KeyboardMotion,
): { readonly value: number; readonly done: boolean } {
  if (elapsed >= motion.duration) return { value: to, done: true };
  const progress = cubicBezier(motion.curve)(Math.max(0, elapsed) / motion.duration);
  return { value: from + (to - from) * progress, done: false };
}

// ---- which elements take the keyboard --------------------------------------------------------

const TEXT_INPUT_TYPES = new Set(["text", "search", "url", "tel", "email", "password", "number", ""]);

export interface ElementKind {
  readonly tag: string;
  readonly type?: string | undefined;
  readonly editable?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly inputMode?: string | undefined;
}

/** True for an element that raises the soft keyboard when it has focus. */
export function takesKeyboard(el: ElementKind): boolean {
  if (el.disabled || el.readOnly || el.inputMode === "none") return false;
  const tag = el.tag.toLowerCase();
  if (tag === "textarea") return true;
  if (tag === "input") return TEXT_INPUT_TYPES.has((el.type ?? "").toLowerCase());
  return el.editable === true;
}

export interface DragInput {
  readonly dx: number;
  readonly dy: number;
}

/**
 * A finger drag that dismisses the keyboard: down, mostly vertical, past a small slop. This is
 * what `keyboardDismissMode = .interactive` does for the part the page can imitate: the keyboard
 * itself cannot follow the finger on the web, so it leaves at the moment the drag is recognised.
 */
export function dragDismisses({ dx, dy }: DragInput, slop = 10): boolean {
  return dy > slop && Math.abs(dy) > Math.abs(dx) * 1.2;
}

/** A tap (not a drag) is a pointer that stayed within the slop. */
export function isTap({ dx, dy }: DragInput, slop = 10): boolean {
  return Math.hypot(dx, dy) <= slop;
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

// ---- scrolling ----------------------------------------------------------------------------------

/** A scroll area that has content to scroll and rests at its end: it should stay there as the page shrinks. */
export function restsAtEnd(box: { scrollTop: number; clientHeight: number; scrollHeight: number }, slop = 2): boolean {
  return box.scrollHeight > box.clientHeight + slop && box.scrollHeight - box.scrollTop - box.clientHeight <= slop;
}

/**
 * How much of a box the keyboard covers, for a box that has to end above it. Measured from where
 * the box really ends, so one that an ancestor has already shrunk, or that stops short of the
 * bottom of the screen, gives up only what is left to give, and nothing is made room for twice.
 */
export function keyboardOverlap(box: {
  readonly bottom: number;
  readonly layoutHeight: number;
  readonly lift: number;
}): number {
  if (box.lift <= 0) return 0;
  return Math.min(box.lift, Math.max(0, box.bottom - (box.layoutHeight - box.lift)));
}

/**
 * How far the window has to move up for a field that the page did not bring clear of the keyboard: a
 * layout with a fixed height (`100vh` inside, a `fixed` panel) has no room to give. 0 where the page
 * made room itself. Never so far that the top of the field leaves the screen.
 */
export function panFor(input: {
  /** The field, measured with the window not panned. */
  readonly top: number;
  readonly bottom: number;
  readonly layoutHeight: number;
  readonly lift: number;
  /** How much further the scroll areas around the field can still scroll it up. */
  readonly scrollable?: number | undefined;
}): number {
  if (input.lift <= 0) return 0;
  const covered = input.bottom - (input.layoutHeight - input.lift) - (input.scrollable ?? 0);
  if (covered <= 0) return 0;
  // Grows into the gap, so that the window does not jump by it at the moment the field is reached.
  const gap = Math.min(8, covered);
  return Math.round(Math.min(covered + gap, Math.max(0, input.top), input.lift));
}
