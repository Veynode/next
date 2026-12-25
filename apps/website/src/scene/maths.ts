export const clamp = (v: number, least = 0, most = 1) => Math.min(most, Math.max(least, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** How far p is on its way from a to b, from 0 to 1. */
export const part = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const ease = (t: number) => t * t * (3 - 2 * t);
/** Goes a little too far, and comes back. */
export const back = (t: number) => {
  const c = 1.9;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
};
/** The middle of a box, and its width. */
export const middle = (r: DOMRect): [x: number, y: number, width: number] => [
  r.left + r.width / 2,
  r.top + r.height / 2,
  r.width,
];
