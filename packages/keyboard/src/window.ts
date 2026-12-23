/**
 * The window under the page: where it rests and how far it is panned. For whoever else moves it
 * (`@veynode/navigation` runs its pages under Safari's bars), so that the two do not pull at it.
 */

export interface BrowserInfo {
  readonly userAgent: string;
  readonly platform: string;
  readonly maxTouchPoints: number;
  /** Only on iOS: opened from the home screen. */
  readonly standalone?: boolean | undefined;
}

/** Any browser on an iPhone or iPad. An iPad says it is a Mac, but no Mac has a touch screen. */
export function onIos(nav: BrowserInfo): boolean {
  return /iP(hone|ad|od)/.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
}

/** How far the page runs past the window, in px. The window then rests `top` px down the document. */
export interface Bleed {
  readonly top: number;
  readonly bottom: number;
}

export const NO_BLEED: Bleed = { top: 0, bottom: 0 };
let bleed = NO_BLEED;
let panned = 0;
const listeners = new Set<() => void>();

/** The same object until it changes. */
export function getBleed(): Bleed {
  return bleed;
}

export function subscribeBleed(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Says how far the page runs past the window from now on. The document must have that room already. */
export function setBleed(next: Bleed): void {
  const changed = next.top !== bleed.top || next.bottom !== bleed.bottom;
  if (changed) {
    bleed = next;
    for (const l of listeners) l();
  }
  holdWindow();
}

/** How far the window is scrolled from its resting place. */
export function windowPan(): number {
  return window.scrollY - bleed.top;
}

/** Moves the window `px` from its resting place, and has it stay there. */
export function panWindow(px: number, force = false): void {
  panned = px;
  // On its way a px is not worth a scroll; at rest it would be left over.
  if (force || Math.abs(windowPan() - px) > (px === 0 ? 0.5 : 1)) window.scrollTo(0, bleed.top + px);
}

/** Puts the window back to where `panWindow` left it, after something else moved it. */
export function holdWindow(): void {
  panWindow(panned);
}
