import type { Entry } from "./match";

export type TransitionKind = "initial" | "none" | "push" | "pop" | "replace";

/**
 * How the stack moved, judged from the two stacks alone, never from which call caused it:
 * a deeper stack is a push, a shallower one a pop, the same depth with another top a replace.
 * A move to another root (a tab switch) is always a replace, so it never slides.
 */
export function classify(prev: readonly Entry[], next: readonly Entry[]): Exclude<TransitionKind, "initial"> {
  let common = 0;
  while (common < prev.length && common < next.length && prev[common]?.key === next[common]?.key) common++;
  if (common === prev.length && common === next.length) return "none";
  if (common === 0 && prev.length > 0 && next.length > 0) return "replace";
  if (next.length > prev.length) return "push";
  if (next.length < prev.length) return "pop";
  return "replace";
}
