/** The list's surroundings in the page: the scroll area it is in, and what else that area holds. */

export function scrollAreaOf(list: Element): HTMLElement {
  for (let el = list.parentElement; el; el = el.parentElement)
    if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
  throw new Error("VirtualList: nothing around it scrolls. Put it in an element with a height and overflow-y: auto.");
}

/** The width rows get. Not from `getBoundingClientRect`, which an animation that scales the page changes. */
export const widthOf = (list: Element): number => parseFloat(getComputedStyle(list).width) || 0;

/** How far below the start of the scroll area's content the list begins. An animation that moves them does not count. */
export function offsetIn(area: HTMLElement, list: HTMLElement): number {
  let px = list.offsetTop;
  let el = list.offsetParent;
  for (; el instanceof HTMLElement && el !== area && area.contains(el); el = el.offsetParent)
    px += el.clientTop + el.offsetTop;
  // Without a position of its own the scroll area is not in that chain, but beside it.
  if (el !== area) px -= area.offsetTop + area.clientTop;
  return Math.max(0, px);
}

/** How far it can scroll in all. */
export const reachOf = (area: HTMLElement): number => area.scrollHeight - area.clientHeight;

/** How far it can still scroll. */
export const toEnd = (area: HTMLElement): number => reachOf(area) - area.scrollTop;

/**
 * Whether it takes no room now, as inside `display: none`. Nothing can be measured or scrolled then. The list can be
 * hidden on its own, in a scroll area that is still seen.
 */
export const isHidden = (area: Element, list?: HTMLElement): boolean =>
  area.clientHeight === 0 || list?.offsetParent === null;

export const viewOf = (area: HTMLElement): string => `${area.clientWidth} ${area.clientHeight}`;
export const sizeOf = (area: HTMLElement): string => `${viewOf(area)} ${area.scrollHeight}`;

/**
 * Calls back when the scroll area, or anything in it before or after the list, has another size. `ruler`: as wide as
 * the list, which says that the list itself is hidden or shown again.
 */
export function watchAround(area: HTMLElement, list: Element, ruler: Element, changed: () => void): () => void {
  const sizes = new ResizeObserver(changed);
  const look = (): void => {
    sizes.disconnect();
    sizes.observe(area);
    sizes.observe(ruler);
    for (let el = list; el !== area && el.parentElement; el = el.parentElement)
      for (const other of el.parentElement.children) if (other !== el) sizes.observe(other);
  };
  // From the next frame on: the list may be drawn while sizes are being reported, and what is observed
  // then would be reported as a loop.
  const start = requestAnimationFrame(look);
  const children = new MutationObserver(look);
  for (let el = list.parentElement; el; el = el === area ? null : el.parentElement)
    children.observe(el, { childList: true });
  return () => {
    cancelAnimationFrame(start);
    sizes.disconnect();
    children.disconnect();
  };
}
