import { duration, ease } from "./tokens"

/*
 * For a moment and not for a state: a style that hangs on "it waits" or "it is refused" would play again each time what
 * it is on is drawn or shown again. The first two are old gestures of the Mac.
 */

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches

const bezier = (curve: readonly number[]) => `cubic-bezier(${curve.join()})`
const UP = "cubic-bezier(0.2, 0.6, 0.35, 1)"
const DOWN = "cubic-bezier(0.65, 0, 0.8, 0.4)"
/** It is squashed from above. */
const transformOrigin = "50% 100%"

/** An icon hops twice, as in the Dock: what it stands for begins to need the person. */
export function hop(icon: Element): void {
  if (still()) return
  icon.animate(
    [
      { offset: 0, translate: "0", easing: UP, transformOrigin },
      { offset: 0.22, translate: "0 -40%", easing: DOWN },
      { offset: 0.44, translate: "0", scale: "1.06 0.94", easing: UP },
      { offset: 0.52, scale: "1" },
      { offset: 0.66, translate: "0 -20%", easing: DOWN },
      { offset: 0.86, translate: "0", scale: "1.03 0.97" },
      { offset: 1, translate: "0", scale: "1", transformOrigin },
    ],
    900,
  )
}

/** A field shakes its head, as the Mac's login does: what is written in it was refused. */
export function shake(field: Element): void {
  if (still()) return
  field.animate(
    {
      translate: ["0", "-9px", "8px", "-6px", "5px", "-2px", "0"],
      offset: [0, 0.15, 0.3, 0.45, 0.6, 0.75, 1],
      easing: bezier(ease.out),
    },
    440,
  )
}

/** Something that was thrown here gives way a little under itself. */
export function settle(what: Element): void {
  if (still()) return
  what.animate(
    { scale: ["1", "0.9", "1.05", "1"], offset: [0, 0.3, 0.65, 1] },
    { duration: duration.travel * 1000, easing: "ease-out" },
  )
}

/** Words that took the place of others rise into it. */
export function rise(words: Element): void {
  if (still()) return
  words.animate(
    { translate: ["0 6px", "0"], opacity: [0, 1] },
    { duration: duration.pop * 1000, easing: bezier(ease.out) },
  )
}
