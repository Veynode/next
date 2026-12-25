/** What the page is moved with. All of `scene/` runs in a browser only, once React has taken the page over. */
export const $ = <T extends Element = HTMLElement>(q: string, from: ParentNode = document) => from.querySelector<T>(q)!;
export const $$ = <T extends Element = HTMLElement>(q: string, from: ParentNode = document) => [
  ...from.querySelectorAll<T>(q),
];
export const root = document.documentElement;

export const small = innerWidth < 900;
export const touch = matchMedia("(pointer:coarse)").matches;
/** Set in the head: not for somebody who wants no movement, nor on a phone that lies on its side. */
export const moves = root.classList.contains("moves");

/** To a place of a scene: 0 is its start, 1 its end. */
export const scrollInto = (scene: HTMLElement, at: number) =>
  scrollTo({ top: scene.offsetTop + at * (scene.offsetHeight - innerHeight), behavior: "smooth" });
