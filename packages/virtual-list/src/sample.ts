import type { ReactNode } from "react";

/**
 * A row, or a part of one, that the list draws once where nobody sees it, in its own place and as wide
 * as its rows, to read from it how high others like it will be. So fonts, line heights, padding and
 * margins are written in one place only: the components and their CSS.
 */
export interface Sample<M> {
  readonly node: ReactNode;
  /** Called when it is drawn, and again at another width or with other fonts. `drawn` is gone afterwards. */
  readonly read: (drawn: HTMLElement) => M;
}

export type Samples = Readonly<Record<string, Sample<any>>>;

/** What was read from each sample, by its name. */
export type Readings<S extends Samples> = { readonly [K in keyof S]: S[K] extends Sample<infer M> ? M : never };

/** How high an element is, with fractions, and whatever an animation around it does. */
export const heightOf = (el: Element): number => parseFloat(getComputedStyle(el).height) || 0;

/** For rows that are all as high as this one. */
export const heightSample = (node: ReactNode): Sample<number> => ({ node, read: heightOf });
