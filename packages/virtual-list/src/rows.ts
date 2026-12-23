import { fontsVersion } from "./fonts";

export type Key = string | number;

/** A row's height: the same for every row, or worked out from the item. */
export type RowHeight<T> = number | ((item: T) => number | undefined);

/**
 * How high an item was when it was last drawn, and at which width. Kept with the item, not with the
 * list: a page that is left and opened again has the same rows in the same places.
 */
const seen = new WeakMap<object, Seen>();

interface Seen {
  readonly px: number;
  readonly width: number;
  readonly fonts: number;
  /** When it took the place of another item, whose height this is. */
  readonly since?: number;
}

/** A row that keeps changing out of sight, as an answer being written, is drawn to be measured when it stops for this long. */
export const SETTLE_MS = 500;

export function drawnAt(item: unknown, px: number, width: number): void {
  if (typeof item === "object" && item !== null) seen.set(item, { px, width, fonts: fontsVersion() });
}

/**
 * Browsers scroll by whole px. With rows of 43.3px what is in view would shift by the rest each time a row above it is
 * measured. So the room of a row is whole; what a browser adds in calculating is no px of its own.
 */
export const whole = (px: number): number => Math.ceil(px - 0.05);

/** The rows' heights at one width, as far as they are known without drawing them. */
export class Heights<T> {
  private readonly objects = new WeakMap<object, number | undefined>();
  private readonly others = new Map<T, number | undefined>();
  private sum = 0;
  private count = 0;

  constructor(
    private readonly height: RowHeight<T> | undefined,
    private readonly width: number,
    private readonly estimate: number,
  ) {}

  private store(item: T): Pick<Map<unknown, number | undefined>, "has" | "get" | "set"> {
    return typeof item === "object" && item !== null
      ? (this.objects as unknown as Map<unknown, number | undefined>)
      : this.others;
  }

  /** The height the item gives itself; undefined if it gives none, or was not asked yet. */
  given(item: T): number | undefined {
    return typeof this.height === "number" ? this.height : this.store(item).get(item);
  }

  asked(item: T): boolean {
    return typeof this.height !== "function" || this.store(item).has(item);
  }

  /** Whether `size` is a better answer than what was measured at another width. */
  knows(item: T): boolean {
    return !this.asked(item) || this.given(item) !== undefined || this.wasDrawnHere(item);
  }

  private wasDrawnHere(item: T): boolean {
    const last = typeof item === "object" && item !== null ? seen.get(item) : undefined;
    return last !== undefined && last.width === this.width && last.fonts === fontsVersion();
  }

  /** What the row counts for until it is drawn, in whole px: its own height, or else a guess. */
  size(item: T): number {
    return whole(this.guess(item));
  }

  private guess(item: T): number {
    const given = this.given(item);
    if (given !== undefined) return given;
    const before = typeof item === "object" && item !== null ? seen.get(item)?.px : undefined;
    if (before !== undefined) return before;
    // Not asked yet: most likely as high as those that were.
    if (this.count > 0 && !this.store(item).has(item)) return this.sum / this.count;
    return this.estimate;
  }

  /** An item that changed counts for as much as before, until it is measured or gives its height itself. */
  carry(before: T, now: T): void {
    if (typeof before !== "object" || before === null || typeof now !== "object" || now === null) return;
    const px = this.given(before) ?? seen.get(before)?.px;
    if (px !== undefined && !seen.has(now))
      seen.set(now, { px, width: 0, fonts: fontsVersion(), since: performance.now() });
  }

  /** Whether the row will be as high as `size` says. A row that has to be drawn is, once it was at this width. */
  private sure(item: T): boolean {
    return this.given(item) !== undefined || typeof item !== "object" || item === null || this.wasDrawnHere(item);
  }

  /**
   * The next rows that have to be drawn to know how high they are, those next to `from` first. `later`:
   * others will have to be, but have just changed.
   */
  unsure(items: readonly T[], from: number, count: number): { rows: number[]; later: boolean } {
    const rows: number[] = [];
    let later = false;
    if (typeof this.height !== "function") return { rows, later };
    const settled = performance.now() - SETTLE_MS;
    const look = (index: number): void => {
      const item = items[index];
      if (item === undefined || this.sure(item)) return;
      if ((seen.get(item as object)?.since ?? settled) > settled) later = true;
      else rows.push(index);
    };
    for (let up = from, down = from + 1; (up >= 0 || down < items.length) && rows.length < count; up--, down++) {
      look(up);
      look(down);
    }
    return { rows, later };
  }

  /**
   * Asks the items for their heights, those next to `from` first, and stops when `ms` are used up, but not before one
   * was asked.
   * Returns whether all are known.
   */
  fill(items: readonly T[], from: number, ms: number): boolean {
    const { height } = this;
    if (typeof height !== "function") return true;
    const until = performance.now() + ms;
    let asked = 0;
    const ask = (item: T): boolean => {
      const store = this.store(item);
      if (store.has(item)) return true;
      // After every one: a single long answer can take all of the time.
      if (asked > 0 && performance.now() > until) return false;
      asked++;
      const given = height(item);
      store.set(item, given);
      if (given !== undefined) {
        this.sum += given;
        this.count++;
      }
      return true;
    };
    for (let up = from, down = from + 1; up >= 0 || down < items.length; up--, down++) {
      if (up >= 0 && up < items.length && !ask(items[up]!)) return false;
      if (down < items.length && !ask(items[down]!)) return false;
    }
    return true;
  }
}

/** Whether two items say the same: the same fields with the same values. */
function same(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  const names = Object.keys(a);
  return (
    names.length === Object.keys(b).length &&
    names.every((name) => Object.hasOwn(b, name) && Object.is(a[name as never], b[name as never]))
  );
}

/**
 * The new items, with the old object in the place of a new one that says the same. So items may be put
 * together anew with every render: only those that changed are drawn and asked for their height again.
 * `replaced` hears of those.
 */
export function steady<T>(
  before: readonly T[],
  now: readonly T[],
  keyOf: (item: T) => Key,
  replaced?: (before: T, now: T) => void,
): readonly T[] {
  if (before === now || before.length === 0) return now;
  const known = new Set(before);
  if (now.every((item) => known.has(item))) return now;
  const old = new Map(before.map((item) => [keyOf(item), item]));
  let changed = now.length !== before.length;
  const items = now.map((item, i) => {
    const last = known.has(item) ? item : old.get(keyOf(item));
    const one = last !== undefined && (last === item || same(last, item)) ? last : item;
    if (last !== undefined && one !== last) replaced?.(last, one);
    changed ||= one !== before[i];
    return one;
  });
  return changed ? items : before;
}

/** Where `key` is now, looking around where it was. -1 if it is gone. */
export function indexOfKey(count: number, keyAt: (index: number) => Key, key: Key, near = 0): number {
  for (let up = Math.min(near, count - 1), down = up + 1; up >= 0 || down < count; up--, down++) {
    if (up >= 0 && keyAt(up) === key) return up;
    if (down < count && keyAt(down) === key) return down;
  }
  return -1;
}

/**
 * Whether the first row in view and another one that was there, or just beside it, are the other way round now: one of
 * them was dragged past the other. Rows that come and go do not count, nor one that was moved past them out of view.
 */
export function movedInView<T>(
  before: readonly T[],
  now: readonly T[],
  view: { startIndex: number; endIndex: number },
  keyOf: (item: T) => Key,
): boolean {
  const { startIndex: first, endIndex: last } = view;
  if (before === now || before[first] === undefined) return false;
  const placeOf = (index: number, near: number): number =>
    indexOfKey(now.length, (i) => keyOf(now[i]!), keyOf(before[index]!), Math.max(0, near));
  const place = placeOf(first, first);
  if (place < 0 || place === first) return false;
  for (let i = Math.max(0, first - 1); i <= Math.min(last + 1, before.length - 1); i++) {
    const other = placeOf(i, place + i - first);
    if (other >= 0 && Math.sign(other - place) !== Math.sign(i - first)) return true;
  }
  return false;
}

/** The rows from one to the other, both included; only these two when there are more than `most`. */
export function between(ends: readonly number[], most: number): readonly number[] {
  const [first, last] = [Math.min(...ends), Math.max(...ends)];
  if (first < 0 || ends.length < 2 || last - first >= most) return ends;
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/**
 * The rows to draw: those in view, as many as fill `ahead` px on either side, and the `kept` ones. Of a list that is out
 * of view the row next to it counts as in view, and `ahead` is what is left of it at that row: with none, none is drawn.
 */
export function rowsToDraw(
  view: { startIndex: number; endIndex: number; count: number },
  sizeAt: (index: number) => number,
  ahead: number,
  kept: readonly number[] = [],
): number[] {
  let first = view.startIndex;
  let last = view.endIndex;
  for (let room = ahead; first > 0 && room > 0;) room -= Math.max(1, sizeAt(--first));
  for (let room = ahead; last < view.count - 1 && room > 0;) room -= Math.max(1, sizeAt(++last));
  const rows = ahead > 0 ? Array.from({ length: last - first + 1 }, (_, i) => first + i) : [];
  const more = kept.filter((i) => i >= 0 && i < view.count && (rows.length === 0 || i < first || i > last));
  return more.length > 0 ? [...new Set([...rows, ...more])].sort((a, b) => a - b) : rows;
}
