import { $ } from "./dom";

/** How far the page is through a scene, from 0 to 1. */
export const through = (box: DOMRect) =>
  box.height > innerHeight * 1.25
    ? -box.top / (box.height - innerHeight)
    : (innerHeight * 0.75 - box.top) / (box.height * 0.85);
export const isSeen = (box: DOMRect) => box.top < innerHeight && box.bottom > 0;

/** A part of the page that moves with the scroll. `draw` gets where it is, before anything was written. */
export type Scene = { el: HTMLElement; draw: (box: DOMRect, now: number) => void };

let isDirty = true;
export const redraw = () => (isDirty = true);

/** `between`: for what never rests, while the page stands still. */
export function startLoop(scenes: Scene[], between?: (now: number) => void) {
  const pins = scenes.map(({ el }) => (el.classList.contains("scene") ? $(".pin", el) : undefined));
  let drawn = 0;
  for (const type of ["scroll", "resize", "demo-used"]) addEventListener(type, redraw, { passive: true });
  // The font and the pictures come later than this, and move what is under them.
  new ResizeObserver(redraw).observe(document.body);
  void document.fonts.ready.then(redraw);

  function frame(now: number) {
    requestAnimationFrame(frame);
    // Safari's bars come and go without a word, and what is pinned moves with them.
    if (now - drawn > 400) isDirty = true;
    if (!isDirty) return between?.(now);
    isDirty = false;
    drawn = now;
    // All is read before anything is written, so that the page is laid out once.
    const h = innerHeight;
    const boxes = scenes.map(({ el }) => el.getBoundingClientRect());
    boxes.forEach((box, n) => {
      // Pinned only while it has to be: see .pin in styles.css.
      pins[n]?.classList.toggle("before", box.top > h * 0.25);
      pins[n]?.classList.toggle("past", box.bottom < h * 0.75);
    });
    scenes.forEach(({ draw }, n) => draw(boxes[n]!, now));
  }
  requestAnimationFrame(frame);
}
