import type { Entry } from "./match";

/** `stack`: one page at a time (a phone). `split`: the stack laid out in regions (a wide screen). */
export type Mode = "stack" | "split";

/** For each slot, the deepest entry that fills it. */
export function slotEntries(stack: readonly Entry[]): Readonly<Record<string, Entry>> {
  const slots: Record<string, Entry> = {};
  for (const entry of stack) slots[entry.route.slot] = entry;
  return slots;
}

/**
 * Where a page's back button leads, or `undefined` for no back button.
 * One page at a time: the page below it. Regions: only a page hidden under it in the same
 * region, since a parent in another region is already on screen.
 */
export function backTargetOf(stack: readonly Entry[], entry: Entry, mode: Mode): Entry | undefined {
  if (stack[entry.depth]?.key !== entry.key) return undefined;
  const parent = stack[entry.depth - 1];
  if (!parent) return undefined;
  if (mode === "stack") return parent;
  return parent.route.slot === entry.route.slot ? parent : undefined;
}
