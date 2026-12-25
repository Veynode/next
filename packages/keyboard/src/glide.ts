/**
 * A move of the page drawn by the browser alone. The page is laid out for where the move ends, what
 * has another place then is found by measuring, and each such part slides there by a `transform`
 * animation. No frame of it needs the page's own thread: it is as smooth while the app is busy, and
 * runs at the rate of the screen where Safari holds `requestAnimationFrame` to 60 a second.
 */

interface Place {
  readonly top: number;
  readonly bottom: number;
}
export type Places = Map<HTMLElement, Place>;

/** One part and how far from its place in the layout it starts and ends, less what its parent moves it. */
export interface Slide {
  readonly el: HTMLElement;
  readonly from: number;
  readonly to: number;
}

/** On an empty box that only keeps room at the end of a page. Nothing is drawn of it, so nothing can show through it. */
export const INSET_SPACER_ATTRIBUTE = "data-stack-inset-spacer";

/** Less than this is not a move. */
const STILL = 0.3;

const placeOf = (el: Element): Place => {
  const { top, bottom } = el.getBoundingClientRect();
  return { top, bottom };
};

/**
 * What can be seen of the page, parents first. Only a box that reaches below `line`, where the keyboard
 * is or was, can change its size, so only the parts of such a box are looked at one by one.
 */
export function placesIn(root: HTMLElement, line: number, height: number): Places {
  const found: Places = new Map();
  const visit = (parent: HTMLElement): void => {
    for (const el of parent.children) {
      if (!(el instanceof HTMLElement)) continue;
      const place = placeOf(el);
      if (place.bottom === place.top && getComputedStyle(el).display === "contents") visit(el);
      // A screen above and below as well: a scroll may bring that much in.
      if (place.bottom < -height || place.top > 2 * height || el.offsetWidth === 0) continue;
      found.set(el, place);
      if (place.bottom > line && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) visit(el);
    }
  };
  visit(root);
  return found;
}

export function placesAgain(known: Places): Places {
  return new Map([...known.keys()].map((el) => [el, placeOf(el)]));
}

/** The parts that move, from what was on screen (`seen`) to where they end, in a page laid out as `laid`. */
export function slidesBetween(seen: Places, laid: Places, end: Places): Slide[] {
  const slides: Slide[] = [];
  const carried = new Map<HTMLElement, { from: number; to: number }>();
  for (const [el, at] of laid) {
    let parent = el.parentElement;
    while (parent && !carried.has(parent)) parent = parent.parentElement;
    const by = (parent && carried.get(parent)) ?? { from: 0, to: 0 };
    const all = { from: (seen.get(el) ?? at).top - at.top, to: (end.get(el) ?? at).top - at.top };
    const own = { el, from: all.from - by.from, to: all.to - by.to };
    const moves = Math.abs(own.from) > STILL || Math.abs(own.to) > STILL;
    carried.set(el, moves ? all : by);
    if (moves) slides.push(own);
  }
  return slides;
}

/**
 * Whether a part would slide over something it never covers at rest and that shows through it: a clear
 * bar under a list whose rows stay where they are. The list ends at the bar only once it is laid out so.
 */
export function showsThrough(slides: readonly Slide[], laid: Places, short: Places): boolean {
  const sliding = new Map(slides.map((s) => [s.el, s]));
  return slides.some(({ el, from, to }) => {
    const mine = short.get(el);
    if (!mine || el.hasAttribute(INSET_SPACER_ATTRIBUTE)) return false;
    for (const other of el.parentElement?.children ?? []) {
      if (other === el || !(other instanceof HTMLElement)) continue;
      const [tall, less] = [laid.get(other), short.get(other)];
      if (!tall || !less || tall.bottom - tall.top <= less.bottom - less.top + 1) continue;
      if (less.bottom > mine.top + 1 && less.top < mine.bottom - 1) continue; // it lies over it at rest too
      const rows = [...sliding.values()].filter((s) => s.el !== other && other.contains(s.el));
      if (rows.some((s) => Math.abs(s.from - from) < 1 && Math.abs(s.to - to) < 1)) continue; // they go along
      const { backgroundColor } = getComputedStyle(el);
      if (/^rgba\(.*, 0?\.?\d*\)$|\/|transparent/.test(backgroundColor)) return true;
    }
    return false;
  });
}

/** What an animation of its own may change on a part that slides: only how it is painted. */
const PAINT = /color|shadow|opacity|outline|filter|^background|^(offset|computedOffset|easing|composite)$/i;

/** Whether something else already moves or sizes one of them; its transform is not ours to replace. */
export function isBusy(slides: readonly Slide[], but: readonly Animation[]): boolean {
  return slides.some(({ el }) =>
    el.getAnimations().some((animation) => {
      if (but.includes(animation)) return false;
      const { effect } = animation;
      if (!(effect instanceof KeyframeEffect)) return true;
      return effect.getKeyframes().some((frame) => Object.keys(frame).some((name) => !PAINT.test(name)));
    }),
  );
}

/** The way in of what carries a field, a sheet that has just opened. */
export interface WayIn {
  readonly animations: readonly Animation[];
  /** Has it lie where it ends, for a look. */
  readonly skip: () => void;
  /** Lets it go on from where it was. */
  readonly goOn: () => void;
}

/** Only a way up can go on as the keyboard's: what comes from the side or grows as well stays what it is. */
export function wayInOf(field: Element): WayIn {
  const ways: { animation: Animation; at: Animation["currentTime"]; end: number }[] = [];
  for (let el: Element | null = field; el; el = el.parentElement) {
    if (!getComputedStyle(el).transform.startsWith("matrix(1, 0, 0, 1, 0, ")) continue;
    for (const animation of el.getAnimations()) {
      if ((animation as Partial<CSSTransition>).transitionProperty !== "transform") continue;
      const end = Number(animation.effect?.getComputedTiming().endTime);
      if (end > 0) ways.push({ animation, at: animation.currentTime, end });
    }
  }
  return {
    animations: ways.map(({ animation }) => animation),
    // Not quite its end: there it would be over, and could not go on.
    skip: () => ways.forEach(({ animation, end }) => (animation.currentTime = end - 0.01)),
    goOn: () => ways.forEach(({ animation, at }) => (animation.currentTime = at)),
  };
}

/**
 * Starts them all, `wait` ms from now, or as far into the move as it is negative. They hold their end until
 * they are cancelled. The wait is a part of the keyframes: were it a `delay`, or the animation paused
 * meanwhile, Safari would hand it to its compositor only as it sets off, and the first frames would be lost.
 */
export function slide(
  slides: readonly Slide[],
  timing: { readonly duration: number; readonly easing: string; readonly wait: number },
): Animation[] {
  const hold = Math.max(0, timing.wait);
  const duration = hold + timing.duration;
  return slides.map(({ el, from, to }) => {
    const { transform } = getComputedStyle(el);
    const own = transform && transform !== "none" ? ` ${transform}` : "";
    const [start, end] = [`translateY(${from}px)${own}`, `translateY(${to}px)${own}`];
    return el.animate(
      [
        ...(hold > 0 ? [{ transform: start, offset: 0 }] : []),
        { transform: start, offset: hold / duration, easing: timing.easing },
        { transform: end, offset: 1 },
      ],
      { duration, delay: Math.min(0, timing.wait), fill: "both" },
    );
  });
}
