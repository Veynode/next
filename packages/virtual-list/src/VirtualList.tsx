import {
  elementScroll,
  observeElementOffset,
  observeElementRect,
  type Rect,
  Virtualizer,
} from "@tanstack/virtual-core";
import {
  type CSSProperties,
  Fragment,
  memo,
  type ReactNode,
  type Ref,
  Suspense,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { onFonts, textConditions } from "./fonts";
import { isHidden, offsetIn, reachOf, scrollAreaOf, sizeOf, toEnd, viewOf, watchAround, widthOf } from "./place";
import {
  between,
  drawnAt,
  Heights,
  indexOfKey,
  type Key,
  movedInView,
  rowsToDraw,
  SETTLE_MS,
  steady,
  whole,
} from "./rows";
import { heightOf, type Readings, type Samples } from "./sample";
import { wheelFling } from "./wheel";

/** Drawn on either side of the view, or as much as the view is high, so that a scroll shows rows that are there already. */
const AHEAD = 800;
/** A list out of view is drawn again each time a scroll has brought it closer by this much, not with every px. */
const STEP = 100;
/** Older rows are asked for this many views before the first one. */
const NEAR = 3;
/**
 * And for a reader who has left the end, who may go up with one fling after the other. An iPhone can only put them in
 * once the list has stood still for a moment, and until then stops at the first row there was.
 */
const NEAR_FLING = 20;
/** Rows that go this many views from the reader or further are not asked for again at once. */
const AROUND = NEAR + 1;
/** This close to the end counts as at the end. */
const END = 24;
/** For the heights of rows out of view, a frame: the rest follows when the page has time. */
const BUDGET_MS = 6;
/** How long the page has for itself after that: more while it is scrolled. */
const REST_MS = 8;
const REST_SCROLLING_MS = 30;
/** A width that changes with every frame, as while a panel slides in, is read when it has come to rest. */
const WIDTH_MS = 100;
/** A smooth scroll to an end that keeps moving away is there after this. */
const ARRIVE_MS = 1000;
/** A scroll that stands still for this long has come to rest. */
const REST_AT_MS = 150;
const ESTIMATE = 80;
/** A selection keeps the rows between its ends drawn, to be copied, as long as there are not more than these. */
const SELECTED = 300;
/** A smooth scroll from further away begins this many views from where it goes. */
const GLIDE = 2;

export interface VirtualListHandle {
  /** Brings the row into view: as little as it takes, or to the start or the middle of the view. */
  scrollTo(key: Key, options?: { align?: "nearest" | "start" | "center"; smooth?: boolean }): void;
  /**
   * Goes to the end and, with `anchor="end"`, stays there. It ends a fling. `onJump`, without `smooth`: how far it went,
   * before that is painted. That is at once, or two frames later when a finger's fling had to be stopped first.
   */
  scrollToEnd(options?: { smooth?: boolean; onJump?: (px: number) => void }): void;
  /**
   * Keeps an element of a row where it is on the screen, `up` px higher, while rows change, also at the
   * end: a line that was clicked, while its panel opens under it. Until the person does something else,
   * or `null`.
   */
  hold(element: Element | null, up?: number): void;
}

/** Where the reader is: the first row in view, and how far below the start of the view it begins. */
export interface VirtualListPosition {
  readonly key: Key;
  /** In px. Negative when the row begins above the view. */
  readonly top: number;
}

/** The first row in view, and the rows that are to stay for the reader, from `first` to `last`. */
export interface VirtualListAround {
  readonly reader: Key;
  readonly first: Key;
  readonly last: Key;
}
/** What the field needs for `aria-controls` and `aria-activedescendant`. */
export interface VirtualListChoice {
  readonly listId: string;
  readonly label: string;
  readonly chosen: Key | undefined;
  readonly optionId: (key: string) => string;
}

/** As it is when it is called, or was when the list went. Undefined when it was not drawn yet. */
type Around = () => VirtualListAround | undefined;

interface Options<T, S extends Samples> {
  readonly items: readonly T[];
  /** Draws one item. */
  readonly children: (item: T, index: number) => ReactNode;
  /**
   * How high a row is: a number for all, or a function of the item, the width, and what the `samples`
   * say. `undefined` for a row that has to be drawn to know: that is done out of sight, a few rows at
   * a time. Without `height` a row is measured when it is scrolled to, which works, but the scroll bar
   * is a guess. Each item is asked once, and again when a field of it changed.
   */
  readonly height?: number | ((item: T, width: number, by: Readings<S>) => number | undefined) | undefined;
  /** Rows to read heights from (see `textSample` and `heightSample`). Make them outside the component. */
  readonly samples?: S | undefined;
  /** What a row of unknown height counts for until it is drawn. Default 80. */
  readonly estimate?: number | undefined;
  /** Space between rows, in px. */
  readonly gap?: number | undefined;
  /** `end` for a chat: it opens at its last row, and stays there while the reader is there. */
  readonly anchor?: "start" | "end" | undefined;
  /**
   * The first row is less than three views away, or twenty for a reader who has left the end: time to load older ones.
   * Called again when they are in, and when it `isClose`: less than three. `around` is for a list that lets go of rows
   * on the other side then: what is further away.
   */
  readonly onNearStart?: ((around: Around, isClose: boolean) => void) | undefined;
  /** The last row is drawn: the same for newer ones. */
  readonly onNearEnd?: ((around: Around) => void) | undefined;
  /** There are rows after the last one that are not here. So nobody is at the end there, and is not taken along with it. */
  readonly hasLater?: boolean | undefined;
  /** For a button that goes to the end: `onAtEndChange={setAtEnd}`. */
  readonly onAtEndChange?: ((atEnd: boolean) => void) | undefined;
  /**
   * What came or grew at the end has just moved what the reader sees up by this many px (down, if it is
   * negative). Called before it is painted: for drawing a jump as a glide.
   */
  readonly onFollow?: ((px: number) => void) | undefined;
  /**
   * Where the list opens, as `onPositionChange` said it. Without it, or when that row is gone, it opens at
   * its first row, or at its end with `anchor="end"`. Only read when it opens.
   */
  readonly defaultPosition?: VirtualListPosition | undefined;
  /**
   * The reader has come to rest at another place, or leaves the list. `undefined` is where a list opens
   * by itself: its start, or its end with `anchor="end"`.
   */
  readonly onPositionChange?: ((position: VirtualListPosition | undefined) => void) | undefined;
  /** One row of it can be chosen with the keys, while the focus is in a field: it is a listbox for a screen reader. */
  readonly choice?: VirtualListChoice | undefined;
  readonly ref?: Ref<VirtualListHandle> | undefined;
}

export interface VirtualListProps<T, S extends Samples = Samples> extends Options<T, S> {
  /** What tells a row from the others, also when rows come before it. Only needed if the items have no `id`. */
  readonly keyOf?: ((item: T) => Key) | undefined;
}

const conditions = (width: number): string => `${width} ${textConditions()}`;

/** What was read last from these samples. */
const lastRead = new WeakMap<Samples, At<Samples>>();

/** Drawn, and as wide as the list, but not to be seen, reached or counted for the height of the page. */
const OUT_OF_SIGHT: CSSProperties = {
  position: "absolute",
  insetInline: 0,
  top: 0,
  height: 0,
  overflow: "hidden",
  visibility: "hidden",
};
/**
 * For `:not()`, to leave out rows that are only drawn to know how high they are. Not by `inert`: a page under a dialog has
 * that, too.
 */
export const DRAWN_AHEAD = "[data-drawn-ahead] *";
/** `flow-root`: a margin inside counts for the row's height instead of leaving it. No rule of the page moves it slowly. */
const ROW: CSSProperties = { position: "absolute", insetInline: 0, display: "flow-root", transition: "none" };
/** What is inside its padding gets another width with the list, and with the size of `rem`. */
const RULER: CSSProperties = { position: "absolute", insetInline: 0, paddingInlineStart: "1rem" };

const idOf = (item: unknown): Key => (item as { id: Key }).id;

/**
 * `items.map(...)` for a list of any length: put it in the same place, in anything that scrolls, with
 * whatever comes before and after it. Only the rows near the view are in the page.
 *
 * ```tsx
 * <PageScroll anchor="end">
 *   <VirtualList items={messages} anchor="end">{(message) => <Message message={message} />}</VirtualList>
 * </PageScroll>
 * ```
 */
export function VirtualList<T extends { readonly id: Key }, S extends Samples = {}>(
  props: VirtualListProps<T, S>,
): ReactNode;
export function VirtualList<T, S extends Samples = {}>(
  props: VirtualListProps<T, S> & { readonly keyOf: (item: T) => Key },
): ReactNode;
export function VirtualList<T, S extends Samples = {}>(props: VirtualListProps<T, S>): ReactNode {
  const list = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const drawnSamples = useRef<HTMLDivElement>(null);
  const rows = useRef<VirtualListHandle>(null);
  const opened = useRef(false);
  // Asked for before there are rows, as when a page opens at one of them.
  const asked = useRef<(to: VirtualListHandle) => void>(undefined);
  // The elements themselves: when React shows a page again, the rows are back before the ref to the list is.
  const [place, setPlace] = useState<{
    readonly area: HTMLElement;
    readonly list: HTMLElement;
    readonly top: number;
  }>();
  const [at, setAt] = useState<At<S>>();
  const keyOf = props.keyOf ?? idOf;
  const { items, height, samples, estimate = ESTIMATE, gap = 0, anchor = "start", defaultPosition } = props;
  // Drawn in the first pass, to be read before anything is seen. The next list with the same ones goes by
  // what was read, as long as it is as wide.
  const [sampling, setSampling] = useState(() => samples !== undefined && !lastRead.has(samples));

  // Nothing is drawn on the server or in the first pass: how high rows are depends on the width.
  useLayoutEffect(() => {
    const el = list.current!;
    const around = scrollAreaOf(el);
    const read = (): At<S> | undefined => {
      const width = widthOf(el);
      if (width === 0) return undefined;
      const now = conditions(width);
      const last = samples && lastRead.get(samples);
      if (last?.at === now) return last as unknown as At<S>;
      if (samples && !drawnSamples.current) flushSync(() => setSampling(true));
      // Drawing them may have drawn a page without this list.
      if (samples && !drawnSamples.current) return undefined;
      const by = Object.entries(samples ?? {}).map(
        ([name, sample], i) => [name, sample.read(drawnSamples.current!.children[i] as HTMLElement)] as const,
      );
      const found = { at: now, width, by: Object.fromEntries(by) as Readings<S> };
      if (samples) lastRead.set(samples, found);
      return found;
    };
    // What was read at another width is close enough for the height until the samples are drawn.
    const found = drawnSamples.current || !samples ? read() : (lastRead.get(samples) as unknown as At<S>);
    // Once: React also runs this when it shows a page again that it had put away.
    if (found && !opened.current) {
      opened.current = true;
      // As high as it will be, before the scroll area around it puts back where it was scrolled to.
      const heights = heightsAt(height, found, estimate);
      const start = opensAt(items, keyOf, anchor, defaultPosition);
      heights.fill(items, start, BUDGET_MS);
      const upTo = (count: number): number =>
        items.slice(0, count).reduce((sum, item) => sum + heights.size(item) + gap, 0);
      el.style.height = `${upTo(items.length) - gap}px`;
      if (defaultPosition && items[start] && keyOf(items[start]) === defaultPosition.key)
        around.scrollTop = offsetIn(around, el) + upTo(start) - defaultPosition.top;
      else if (anchor === "end") around.scrollTop = around.scrollHeight;
    }
    setPlace({ area: around, list: el, top: around.scrollTop });
    let known = conditions(widthOf(el));
    const fits = found?.at === known;
    if (fits) setAt(found);
    // They are many elements, and some move: once read they go.
    setSampling(false);
    let blank = !found;
    let moved = false;
    const again = (): void => {
      const now = read();
      // Hidden: it stays as it was, and goes on when it is seen again.
      if (!now) return;
      known = now.at;
      blank = false;
      moved = false;
      // Another object, also at the width it had: rows were measured at those on the way.
      flushSync(() => {
        setAt({ ...now });
        setSampling(false);
      });
    };
    let resting = 0;
    const sizes = new ResizeObserver(() => {
      clearTimeout(resting);
      const width = widthOf(el);
      if (width === 0) return;
      moved ||= conditions(width) !== known;
      if (moved) resting = window.setTimeout(again, blank ? 0 : WIDTH_MS);
    });
    const stop = onFonts(again);
    // Still before anything is seen.
    if (found && !fits) queueMicrotask(again);
    // Not the list itself: rows that are measured change its height, which the browser would report
    // as a loop ("ResizeObserver loop completed with undelivered notifications").
    sizes.observe(ruler.current!);
    // Rows that are as wide as they get may lie in an area that still slides wider: it rests only once that does.
    sizes.observe(around);
    return () => {
      clearTimeout(resting);
      sizes.disconnect();
      stop();
    };
    // Only what it opens with.
  }, []);

  useImperativeHandle(
    props.ref,
    () => {
      const tell = (command: (to: VirtualListHandle) => void): void => {
        if (rows.current) command(rows.current);
        else asked.current = command;
      };
      return {
        scrollTo: (key, options) => tell((to) => to.scrollTo(key, options)),
        scrollToEnd: (options) => tell((to) => to.scrollToEnd(options)),
        hold: (element, up) => rows.current?.hold(element, up),
      };
    },
    [],
  );
  const ready = place !== undefined && at !== undefined;
  useLayoutEffect(() => {
    if (ready && rows.current) asked.current?.(rows.current);
    asked.current = undefined;
  }, [ready]);

  return (
    <div
      ref={list}
      role={props.choice ? "listbox" : "list"}
      id={props.choice?.listId}
      aria-label={props.choice?.label}
      style={{ position: "relative", transition: "none" }}
    >
      <div ref={ruler} aria-hidden="true" style={RULER} />
      {samples && sampling && (
        <div ref={drawnSamples} aria-hidden="true" inert style={OUT_OF_SIGHT}>
          {Object.entries(samples).map(([name, { node }]) => (
            <div key={name} style={ROW}>
              {node}
            </div>
          ))}
        </div>
      )}
      {place && at && (
        <Rows<T, S>
          {...props}
          ref={rows}
          keyOf={keyOf}
          estimate={estimate}
          gap={gap}
          anchor={anchor}
          {...place}
          at={at}
        />
      )}
    </div>
  );
}

/** The row a list opens at. */
function opensAt<T>(
  items: readonly T[],
  keyOf: (item: T) => Key,
  anchor: "start" | "end",
  position: VirtualListPosition | undefined,
): number {
  const end = anchor === "end" ? items.length - 1 : 0;
  const index = position ? indexOfKey(items.length, (i) => keyOf(items[i]!), position.key, end) : -1;
  return index < 0 ? end : index;
}

const samePosition = (a: VirtualListPosition | undefined, b: VirtualListPosition | undefined): boolean =>
  a?.key === b?.key && Math.abs((a?.top ?? 0) - (b?.top ?? 0)) < 1;

/** `adjustments`: the engine corrects the position, nobody asked for another. */
interface ScrollBy {
  readonly adjustments?: number;
  readonly behavior?: ScrollBehavior;
}

/** What the heights depend on besides the items. */
interface At<S extends Samples> {
  /** The conditions it was read in. */
  readonly at: string;
  readonly width: number;
  readonly by: Readings<S>;
}

const heightsAt = <T, S extends Samples>(height: Options<T, S>["height"], at: At<S>, estimate: number): Heights<T> =>
  new Heights<T>(typeof height === "function" ? (item) => height(item, at.width, at.by) : height, at.width, estimate);

interface RowsProps<T, S extends Samples> extends Options<T, S> {
  readonly keyOf: (item: T) => Key;
  readonly estimate: number;
  readonly gap: number;
  readonly anchor: "start" | "end";
  readonly list: HTMLElement;
  readonly area: HTMLElement;
  /** Where the list opened. */
  readonly top: number;
  readonly at: At<S>;
}

function Rows<T, S extends Samples>(given: RowsProps<T, S>): ReactNode {
  // While it is hidden the place of the reader is not known, so nothing changes: it is shown again as it
  // was, and what came in the meantime comes then.
  const lastShown = useRef(given);
  if (!isHidden(given.area, given.list)) lastShown.current = given;
  const props = lastShown.current;
  const { keyOf, height, estimate, gap, anchor, list, area, at, children, choice } = props;
  const latest = useRef(props);
  // A `height` written in place is another function with every render, and says the same.
  const heights = useMemo(
    () => heightsAt(height, at, estimate),
    // oxlint-disable-next-line react/preserve-manual-memoization -- the React Compiler leaves this component as it is
    [typeof height === "number" ? height : 0, at, estimate],
  );
  /** Those of the last redraw. */
  const last = useRef(heights);
  /** Items that took the place of others, until they were asked for their height. */
  const replaced = useRef(new Set<T>());
  const [engine] = useState(() => ({
    current: undefined as Virtualizer<HTMLElement, HTMLElement, Key> | undefined,
    start: opensAt(props.items, keyOf, anchor, given.defaultPosition),
  }));

  /** Until the next commit: a row was dragged past the reader's, or that one itself. The view does not go after it. */
  const displaced = useRef(false);
  const items = useMemo(() => {
    const before = latest.current.items;
    const now = steady(before, props.items, keyOf, (one, other) => {
      last.current.carry(one, other);
      replaced.current.delete(one);
      replaced.current.add(other);
    });
    const view = engine.current?.range;
    displaced.current = !!view && movedInView(before, now, view, keyOf);
    return now;
  }, [props.items]);
  latest.current = { ...props, items };
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // Counts the heights that were worked out later.
  const [filled, setFilled] = useState(0);
  const offset = useRef(-1);
  if (offset.current < 0) offset.current = offsetIn(area, list);

  /** While true, the list redraws once at the end instead of with each change. */
  const busy = useRef(false);
  const changed = useRef(false);
  const drawn = useRef(new Map<Key, HTMLElement>());
  const fresh = useRef(new Set<Key>());
  /** How far the reader is from the end. */
  const endFrom = (): number => (latest.current.hasLater ? Number.POSITIVE_INFINITY : toEnd(area));
  /** The reader is at the end and stays there, whatever changes. */
  // What is around the list may have grown since it opened there. Only a page that put back where it was
  // scrolled to has moved.
  const stays = useRef(
    anchor === "end" && !given.defaultPosition && (Math.abs(area.scrollTop - given.top) <= 1 || toEnd(area) <= END),
  );
  /**
   * How far the area could scroll when the reader came close to the end by themselves. As long as nothing has come since,
   * the last bit is theirs to go: going there for them would end their fling.
   */
  const reached = useRef<number>(undefined);
  /** Where it opens, until it has: rows on the way there may turn out to be higher than they were said to be. */
  const returning = useRef(given.defaultPosition);

  /** How far the list was from the view when its rows were chosen. */
  const away = useRef(0);
  /** How much there is below the list in the area, as of the last redraw that drew rows. */
  const below = useRef(Number.POSITIVE_INFINITY);
  const viewHeight = (): number => v.scrollRect?.height ?? 0;
  const aheadNow = (): number => Math.max(AHEAD, viewHeight());
  /**
   * `px`: where the engine has the reader. When rows turn out to be shorter, that is past the end of the area until the
   * browser says otherwise: the list is not out of view then.
   */
  const awayAt = (px: number): number => {
    const first = v.measurementsCache[0];
    const last = v.measurementsCache[v.options.count - 1];
    if (!first || !last) return 0;
    const top = Math.min(px, Math.max(0, last.end + below.current - viewHeight()));
    return Math.floor(Math.max(0, first.start - top - viewHeight(), top - last.end) / STEP) * STEP;
  };

  /**
   * The first row in view and how far below the start of the view it was painted. `top`: where the area was scrolled to
   * then, and with what the list has scrolled since. What it is off by now is the reader's doing.
   */
  const mark = useRef<{ readonly key: Key; readonly y: number; top: number }>(undefined);

  /** The height of the view when it was last seen. */
  const tall = useRef(0);
  const around = useRef<Around>(undefined);
  around.current = () => {
    if (!mark.current) return undefined;
    const { key: reader, y } = mark.current;
    const index = indexOfKey(items.length, rows.getItemKey, reader, v.range?.startIndex);
    if (index < 0) return undefined;
    v.getTotalSize(); // lays out what was measured since
    const top = v.measurementsCache[index]!.start - y;
    const keyAt = (px: number): Key => v.getVirtualItemForOffset(px)?.key ?? reader;
    return { reader, first: keyAt(top - AROUND * tall.current), last: keyAt(top + (1 + AROUND) * tall.current) };
  };
  const [aroundNow] = useState(() => (): VirtualListAround | undefined => around.current!());

  /** Rows came before the reader's, until these are measured. */
  const cameInFront = useRef(false);

  // A new `getItemKey` makes the engine lay out all rows again, around the one the reader is at.
  const rows = useMemo(() => {
    const near = engine.current?.range?.startIndex ?? engine.start;
    // Rows may have come before it.
    const now = mark.current ? indexOfKey(items.length, (i) => keyOf(items[i]!), mark.current.key, near) : -1;
    if (now > near) cameInFront.current = true;
    const complete = heights.fill(items, Math.min(now < 0 ? near : now, items.length - 1), BUDGET_MS);
    // At another width or with another font what was measured does not count any more, except where nothing
    // better is known. The same for a row out of view that now gives its height.
    const measured = engine.current?.itemSizeCache;
    if (last.current !== heights) for (const item of items) if (heights.knows(item)) measured?.delete(keyOf(item));
    for (const item of replaced.current) {
      if (heights.given(item) !== undefined && !drawn.current.has(keyOf(item))) measured?.delete(keyOf(item));
      if (heights.asked(item)) replaced.current.delete(item);
    }
    return {
      complete,
      getItemKey: (i: number) => keyOf(items[i]!),
      estimateSize: (i: number) => heights.size(items[i]!),
    };
  }, [items, heights, filled]);

  // The field that a row is chosen from lies over the start of the view. A chat goes on by its own way (`useGoTo`).
  const [covered] = useState(
    () => (choice !== undefined && Number.parseFloat(getComputedStyle(area).scrollPaddingTop)) || 0,
  );
  const options = {
    scrollPaddingStart: covered,
    count: items.length,
    getItemKey: rows.getItemKey,
    estimateSize: rows.estimateSize,
    getScrollElement: () => area,
    initialRect: { width: area.clientWidth, height: area.clientHeight },
    initialOffset: () => area.scrollTop,
    observeElementRect: (engine: Virtualizer<HTMLElement, HTMLElement, Key>, changed: (rect: Rect) => void) =>
      resized(engine, (rect) => {
        hush();
        changed(rect);
      }),
    // The engine only knows which rows are in view. Those of a list that comes closer are drawn before that.
    observeElementOffset: (
      engine: Virtualizer<HTMLElement, HTMLElement, Key>,
      moved: (px: number, scrolling: boolean) => void,
    ) =>
      scrolled(engine, (px, scrolling) => {
        moved(px, scrolling);
        const now = awayAt(px);
        if (now !== away.current && Math.min(now, away.current) < aheadNow()) redraw();
      }),
    scrollToFn: (px: number, how: ScrollBy, engine: Virtualizer<HTMLElement, HTMLElement, Key>) => {
      const before = area.scrollTop;
      elementScroll(px, how, engine);
      const went = area.scrollTop - before;
      if (mark.current) mark.current.top += went;
      // Its own corrections are not the reader's doing.
      if (how.adjustments !== undefined) lastView.current.top += went;
      else jumping.current?.(went);
    },
    gap,
    // What is above the list in the scroll area, as padding: the engine then keeps the reader's row
    // in place when that changes too.
    paddingStart: offset.current,
    // `end` holds the reader's row when rows come before it. At the very start a new first row is
    // shown instead. Staying at the end is ours (`stays`), so the engine never counts as being there.
    anchorTo:
      !displaced.current &&
      (anchor === "end" ||
        (engine.current?.scrollOffset ?? area.scrollTop) > (engine.current?.options.paddingStart ?? offset.current))
        ? ("end" as const)
        : ("start" as const),
    scrollEndThreshold: -1,
    rangeExtractor: (view: { startIndex: number; endIndex: number; count: number }): number[] => {
      const near = view.startIndex;
      const { focus, first, last } = inUse(list);
      const at = (key: Key): number => indexOfKey(view.count, rows.getItemKey, key, near);
      // One end outside of the list: every row on that side is selected.
      const ends = [first, last].map((key, side) => {
        if (key !== undefined) return at(key);
        const other = side === 0 ? last : first;
        if (other === undefined) return -1;
        const outermost = side === 0 ? 0 : view.count - 1;
        const inView = side === 0 ? view.startIndex : view.endIndex;
        return Math.abs(outermost - at(other)) < SELECTED ? outermost : inView;
      });
      const kept = [...(focus === undefined ? [] : [at(focus)]), ...between(ends, SELECTED)];
      away.current = awayAt(v.scrollOffset ?? area.scrollTop);
      return rowsToDraw(view, (i) => v.measurementsCache[i]?.size ?? estimate, aheadNow() - away.current, kept);
    },
    onChange: (_: unknown, sync: boolean) => {
      changed.current = true;
      if (busy.current || !sync) redraw();
      else flushSync(redraw);
    },
  };
  /** For a jump to the end that was asked for, until it is made. */
  const jumping = useRef<(px: number) => void>(undefined);
  const lastSize = useRef("");
  const lastView = useRef({ top: 0, size: "", height: 0 });
  /** How far the reader has scrolled since: not what the layout did to a view of another size. */
  const movedBy = (): number => {
    const { top, size } = lastView.current;
    const px = viewOf(area) === size ? area.scrollTop - top : 0;
    return Math.abs(px) >= 1 ? px : 0;
  };
  const wasHidden = useRef(false);
  /** Hidden still. If not, it is where it was: Safari has it at the top when it is shown again. */
  const isAway = (): boolean => {
    if (isHidden(area)) wasHidden.current = true;
    else if (wasHidden.current) {
      wasHidden.current = false;
      if (area.scrollTop === 0) area.scrollTop = lastView.current.top;
    }
    return isHidden(area, list);
  };
  /** The reader went down last, not up. */
  const down = useRef(false);

  engine.current ??= new Virtualizer<HTMLElement, HTMLElement, Key>(options);
  const v: Virtualizer<HTMLElement, HTMLElement, Key> = engine.current;
  v.setOptions(options);
  if (viewHeight() > 0) tall.current = viewHeight();
  const visible = v.getVirtualItems();
  const total = Math.max(0, v.getTotalSize() - offset.current);

  /** False while the width changes: the rows that are drawn are measured, the others wait for the new width. */
  const fits = (): boolean => Math.abs(widthOf(list) - at.width) < 0.5;

  /** Tells the engine how high a drawn row is. `seen`: it was drawn before, and has another size now. */
  const measured = (key: Key, px: number, seen = false): void => {
    const el = drawn.current.get(key);
    const index = el ? indexOfKey(items.length, rows.getItemKey, key, Number(el.dataset["index"])) : -1;
    if (index < 0) return;
    const given = heights.given(items[index]!);
    if (fits()) {
      if (given === undefined) drawnAt(items[index], px, at.width);
      else if (Math.abs(given - px) >= 0.5) tellOff(key, given, px);
    }
    const before = v.measurementsCache[index]?.size ?? 0;
    // Rounded up, it has up to a px more than it needs. Half a px more or less is no reason to move the others.
    if (before - px < 1.5 && px - before < 0.5) return;
    // The engine moves the reader by all of what it measures for the first time. It was only never told.
    if (seen && !v.itemSizeCache.has(key)) v.itemSizeCache.set(key, before);
    v.resizeItem(index, whole(px));
  };
  const measure = useRef(measured);
  measure.current = measured;

  const [sizes] = useState(
    () =>
      new ResizeObserver((entries) => {
        if (isHidden(area, list)) return;
        changed.current = false;
        busy.current = true;
        for (const { target, borderBoxSize } of entries) {
          const key = keys.get(target);
          if (key !== undefined && target.isConnected) measure.current(key, borderBoxSize[0]!.blockSize, true);
        }
        busy.current = false;
        if (changed.current) flushSync(redraw);
      }),
  );
  const [attach] = useState(() => (key: Key, el: HTMLElement) => {
    keys.set(el, key);
    drawn.current.set(key, el);
    fresh.current.add(key);
    // It is measured right away; later sizes are watched from the next frame on, since a row that is
    // drawn while others are being measured would be reported as a loop.
    const watch = requestAnimationFrame(() => sizes.observe(el));
    return () => {
      cancelAnimationFrame(watch);
      sizes.unobserve(el);
      if (drawn.current.get(key) === el) drawn.current.delete(key);
      fresh.current.delete(key);
    };
  });

  /** The room a row keeps while its content is on its way. */
  const [roomOf] = useState(() => (key: Key, near: number): number => {
    const { items, keyOf } = latest.current;
    const index = indexOfKey(items.length, (i) => keyOf(items[i]!), key, near);
    return engine.current?.measurementsCache[index]?.size ?? estimate;
  });

  /** Where the reader is, and what the app was told of it. */
  const position = useRef(given.defaultPosition);
  const told = useRef(given.defaultPosition);
  const telling = useRef(0);
  const tell = (): void => {
    clearTimeout(telling.current);
    if (samePosition(position.current, told.current)) return;
    told.current = position.current;
    latest.current.onPositionChange?.(position.current);
  };
  // On leaving, for a reader who has just scrolled. Not from the page: that may be gone by now.
  useLayoutEffect(() => tell, []);

  const yOf = (index: number): number => {
    v.getTotalSize(); // lays out what was measured since
    return (v.measurementsCache[index]?.start ?? 0) - area.scrollTop;
  };
  /** The same as it is painted: what the engine has to correct while the reader scrolls, it keeps back until later. */
  const yPainted = (index: number): number => {
    const y = yOf(index); // before the end is read, which it may move
    const keptBack = (v.measurementsCache.at(-1)?.end ?? 0) - v.getTotalSize();
    return y - keptBack;
  };
  const marked = (): void => {
    const index = v.range?.startIndex;
    mark.current =
      index === undefined || !items[index]
        ? undefined
        : { key: keyOf(items[index]), y: yPainted(index), top: area.scrollTop };
    const opens = anchor === "end" ? stays.current || endFrom() <= END : area.scrollTop <= 0;
    const now = opens || !mark.current ? undefined : { key: mark.current.key, top: mark.current.y };
    if (samePosition(now, position.current)) return;
    position.current = now;
    clearTimeout(telling.current);
    telling.current = window.setTimeout(tell, REST_AT_MS);
  };
  const setMark = useRef(marked);
  setMark.current = marked;
  // What opens, or gets another width, is no news at the end. Nor is another size of the view or of what is around.
  const quiet = useRef(0);
  const hush = (): void => {
    cancelAnimationFrame(quiet.current);
    quiet.current = requestAnimationFrame(() => (quiet.current = 0));
  };
  /** `scrolled`: how far of it the reader went. */
  const followed = (scrolled: number): void => {
    const { onFollow } = latest.current;
    if (!onFollow || !mark.current || quiet.current !== 0 || !fits()) return;
    const { key, y } = mark.current;
    const index = indexOfKey(items.length, rows.getItemKey, key, v.range?.startIndex);
    const px = index < 0 ? 0 : y - yPainted(index) - scrolled;
    if (Math.abs(px) >= 1) onFollow(px);
  };

  /** What stays where it is on the screen, and how far below the start of the scroll area that is. */
  const held = useRef<{ readonly el: Element; readonly y: number }>(undefined);
  const yNow = (el: Element): number => el.getBoundingClientRect().top - area.getBoundingClientRect().top;
  const keepHeld = (): void => {
    if (!held.current) return;
    const { el, y } = held.current;
    if (!el.isConnected) held.current = undefined;
    else if (Math.abs(yNow(el) - y) >= 1) v.scrollToOffset(area.scrollTop + yNow(el) - y, { behavior: "auto" });
  };

  const settled = useRef(0);
  const goBack = (): void => {
    const to = returning.current;
    if (!to || items.length === 0) return;
    const index = indexOfKey(items.length, rows.getItemKey, to.key, engine.start);
    if (index < 0) {
      returning.current = undefined;
      stays.current = anchor === "end";
      return;
    }
    // At another width the row may be lower than what was above the view then.
    const size = v.measurementsCache[index]?.size ?? 0;
    const px = yOf(index) - Math.max(to.top, 1 - size);
    const before = area.scrollTop;
    if (Math.abs(px) >= 1) v.scrollToOffset(before + px, { behavior: "auto" });
    if (area.scrollTop !== before) {
      // Safari says that it has scrolled only after it has painted: the rows there are drawn now.
      v.scrollOffset = area.scrollTop;
      redraw();
    }
    // From then on the engine keeps the reader's row where it is.
    settled.current ||= requestAnimationFrame(() => {
      if (!returning.current) return;
      returning.current = undefined;
      // In a higher view the row cannot be that far up any more: the reader is at the end, and stays there.
      if (anchor === "end" && endFrom() <= 1) stays.current = true;
    });
  };

  /** For a smooth scroll to the end. */
  const arriving = useRef(0);
  const gliding = useRef(false);
  /** Asked for while it was hidden. */
  const whenShown = useRef<() => void>(undefined);

  const [wheel] = useState(() => wheelFling(area));
  const dragged = useRef(false);
  /** The finger is lifted, and the scroll may go on by itself. */
  const flung = useRef(false);
  const inHand = (): boolean => {
    flung.current &&= v.isScrolling;
    return dragged.current || flung.current;
  };
  const atEnd = useRef<boolean>(undefined);
  const report = (): void => {
    lastSize.current = sizeOf(area);
    lastView.current = { top: area.scrollTop, size: viewOf(area), height: area.scrollHeight };
    const now = endFrom() <= END;
    if (now === atEnd.current) return;
    atEnd.current = now;
    latest.current.onAtEndChange?.(now);
  };

  useLayoutEffect(() => v._didMount(), [v]);

  // Hidden for less than a frame, nothing says that it is back.
  useLayoutEffect(() => {
    if (props === given) return;
    const frame = requestAnimationFrame(() => {
      if (!isHidden(area, list)) redraw();
    });
    return () => cancelAnimationFrame(frame);
  });

  // What is above the list may have changed in the same redraw: known now, it is corrected before the
  // browser moves to the end of what got shorter and says that the reader scrolled there.
  const shifted = useRef(false);
  useLayoutEffect(() => {
    if (isAway()) return;
    const now = offsetIn(area, list);
    if (now === offset.current) return;
    offset.current = now;
    shifted.current = true;
    redraw();
  }, [props]);

  // What is drawn is measured again then.
  useLayoutEffect(() => {
    if (last.current === heights) return;
    last.current = heights;
    hush();
    for (const key of drawn.current.keys()) fresh.current.add(key);
  }, [heights]);

  // After every redraw, in this order: make room, let the engine scroll, measure what is new, go to
  // the end if that is where the reader is. While hidden all of it waits.
  useLayoutEffect(() => {
    displaced.current = false;
    if (isAway()) return;
    // Safari knows where the reader has scrolled to before it says so. Without this a fling that comes to the end would
    // be drawn as if something had come. What got shorter moves the area as well, and that is news.
    const scrolled = area.scrollHeight < lastView.current.height ? 0 : area.scrollTop - (mark.current?.top ?? 0);
    // The reader has just scrolled up, and the event that says so is still to come.
    if (movedBy() < 0) {
      down.current = false;
      if (toEnd(area) >= 1) stays.current = false;
    }
    busy.current = true;
    list.style.height = `${total}px`;
    v._willUpdate();
    if (visible.length > 0) below.current = area.scrollHeight - offset.current - total;
    const found = [...fresh.current].map((key) => [key, heightNow(drawn.current.get(key))] as const);
    fresh.current.clear();
    // At the very top one of those that came may begin in view, in what is above the list: the reader does not look at it.
    if (cameInFront.current && mark.current && v.options.anchorTo === "end") {
      const reader = indexOfKey(items.length, rows.getItemKey, mark.current.key, v.range?.startIndex);
      v.shouldAdjustScrollPositionOnItemSizeChange = ({ index }) => index < reader;
    }
    cameInFront.current = false;
    for (const [key, px] of found) measured(key, px);
    v.shouldAdjustScrollPositionOnItemSizeChange = undefined;
    goBack();
    // Not from under a finger, nor out of a fling: when it has come to rest.
    if (toEnd(area) <= 1) reached.current = undefined;
    else if (stays.current && reachOf(area) !== reached.current && !inHand()) v.scrollToEnd();
    keepHeld();
    // What got shorter has brought the reader to the end, without a scroll that says so. If it is above the list,
    // the redraw that follows puts the reader back.
    if (
      anchor === "end" &&
      !shifted.current &&
      !held.current &&
      !returning.current &&
      endFrom() <= 1 &&
      area.scrollHeight < lastView.current.height
    )
      stays.current = true;
    shifted.current = false;
    busy.current = false;
    if (stays.current) followed(scrolled);
    marked();
    report();
    if (props !== given) return;
    whenShown.current?.();
    whenShown.current = undefined;
  });

  // The rest of the heights, a little at a time. Not while it is hidden: where the reader is cannot be read then, and
  // the redraw when it is shown goes on with it.
  const filling = useRef(0);
  useLayoutEffect(() => {
    if (rows.complete || filling.current !== 0 || isHidden(area, list)) return;
    const next = (): void => {
      filling.current = window.setTimeout(
        () => {
          filling.current = 0;
          if (isHidden(area, list)) return;
          // After the event for a scroll that has just been made: until then the engine would go back to where it
          // knows the reader.
          if (movedBy() === 0) flushSync(() => setFilled((n) => n + 1));
          else next();
        },
        v.isScrolling ? REST_SCROLLING_MS : REST_MS,
      );
    };
    next();
  });
  useEffect(
    () => () => {
      clearTimeout(filling.current);
      filling.current = 0;
    },
    [],
  );

  // Rows that have to be drawn to know how high they are: a few at a time, out of sight, those next to
  // the reader first, while the reader does not scroll.
  const [ahead, setAhead] = useState<readonly number[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const pace = useRef({ rows: 1, wait: REST_MS, timer: 0 });
  /** Returns after how long there is more to do, if there is. */
  const measureAhead = (): number | undefined => {
    if (isHidden(area, list)) return undefined;
    if (v.isScrolling || dragged.current) return pace.current.wait;
    if (!fits()) return WIDTH_MS;
    const { rows: next, later } = heights.unsure(items, v.range?.startIndex ?? 0, pace.current.rows);
    const undrawn = next.filter((i) => {
      const key = keyOf(items[i]!);
      const el = drawn.current.get(key);
      if (el) measured(key, heightNow(el));
      return !el;
    });
    if (undrawn.length > 0) {
      const began = performance.now();
      flushSync(() => setAhead(undrawn));
      const found = undrawn.map((index, i) => [index, heightNow(stage.current!.children[i])] as const);
      busy.current = true;
      for (const [index, size] of found) {
        drawnAt(items[index], size, at.width);
        v.resizeItem(index, whole(size));
      }
      busy.current = false;
      flushSync(() => setAhead([]));
      const took = performance.now() - began;
      // Half a frame at a time, and a quarter of the time.
      pace.current.rows = Math.min(20, Math.max(1, Math.floor((undrawn.length * 8) / Math.max(took, 0.5))));
      pace.current.wait = Math.max(REST_MS, took * 3);
    }
    return next.length > 0 ? pace.current.wait : later ? SETTLE_MS : undefined;
  };
  const more = useRef(measureAhead);
  more.current = measureAhead;
  const goAhead = (): void => {
    if (!rows.complete || pace.current.timer !== 0) return;
    const wait = (ms: number): void => {
      pace.current.timer = window.setTimeout(() => {
        pace.current.timer = 0;
        const next = more.current();
        if (next !== undefined) wait(next);
      }, ms);
    };
    wait(pace.current.wait);
  };
  const resume = useRef(goAhead);
  resume.current = goAhead;
  useEffect(() => goAhead(), [rows]);
  useEffect(
    () => () => {
      clearTimeout(pace.current.timer);
      pace.current.timer = 0;
    },
    [],
  );

  useLayoutEffect(() => {
    const anchoring = area.style.overflowAnchor;
    // The browser would correct the position as well.
    area.style.overflowAnchor = "none";
    const aroundChanged = (): void => {
      if (isAway()) return;
      offset.current = offsetIn(area, list);
      hush();
      flushSync(redraw);
      resume.current();
    };
    hush();
    const stop = watchAround(area, list, list.firstElementChild!, aroundChanged);
    // Only the reader leaves the end. A scroll event that comes with a new size is the layout's.
    const mine = latest.current.anchor === "end";
    // However little it is, up is away from the end: what comes next would pull the reader back.
    const rests = (): void => {
      const px = movedBy();
      if (px !== 0) down.current = px > 0;
      // More came while the finger was down, or before the fling was over.
      if (inHand() && stays.current && px >= 0) return;
      const left = endFrom();
      if (!mine || left > END || (px < 0 && left >= 1)) stays.current = false;
      else if (left <= 1 || down.current) {
        if (!stays.current) reached.current = reachOf(area);
        stays.current = true;
      }
    };
    const onLift = (): void => {
      if (!dragged.current) return;
      rests();
      dragged.current = false;
      flung.current = true;
      if (stays.current) redraw();
    };
    // The person does something else than wait for what is held.
    const letGo = (event: Event): void => {
      // The engine would hear the person scroll, and keep back what it has to correct.
      if (event instanceof WheelEvent && wheel.heard(event)) return event.stopImmediatePropagation();
      wheel.free();
      jumping.current = undefined;
      clearTimeout(arriving.current);
      returning.current = undefined;
      // The engine would go on to where it was sent.
      if (gliding.current && !stays.current) v.scrollToOffset(area.scrollTop, { behavior: "auto" });
      gliding.current = false;
      if (!held.current) return;
      held.current = undefined;
      stays.current = mine && endFrom() <= END;
    };
    const onScroll = (): void => {
      if (isAway()) return;
      if (sizeOf(area) === lastSize.current) {
        if (!held.current && !returning.current) rests();
        setMark.current();
      }
      // Content got shorter and the browser moved to the new end. Correct that first, or the engine
      // takes it for the reader's doing.
      else aroundChanged();
      report();
    };
    const onDrag = (): void => {
      dragged.current = true;
    };
    const passive = { passive: true };
    const before = { passive: true, capture: true };
    const acts = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    for (const act of acts) area.addEventListener(act, letGo, before);
    // Before the engine's listener, which redraws.
    area.addEventListener("scroll", onScroll, before);
    area.addEventListener("touchmove", onDrag, passive);
    area.addEventListener("touchend", onLift, passive);
    area.addEventListener("touchcancel", onLift, passive);
    return () => {
      stop();
      cancelAnimationFrame(quiet.current);
      clearTimeout(arriving.current);
      wheel.free();
      sizes.disconnect();
      area.style.overflowAnchor = anchoring;
      for (const act of acts) area.removeEventListener(act, letGo, before);
      area.removeEventListener("scroll", onScroll, { capture: true });
      area.removeEventListener("touchmove", onDrag);
      area.removeEventListener("touchend", onLift);
      area.removeEventListener("touchcancel", onLift);
    };
  }, [area, v]);

  const from = v.range?.startIndex ?? 0;
  const above = (v.measurementsCache[from]?.start ?? 0) - v.options.scrollMargin;
  const isClose = above < NEAR * viewHeight();
  const isNear = isClose || (atEnd.current === false && above < NEAR_FLING * viewHeight());
  const first = isNear && items.length > 0 ? keyOf(items[0]!) : undefined;
  const final = visible.at(-1)?.index === items.length - 1 ? visible.at(-1)!.key : undefined;
  useLayoutEffect(() => {
    if (first !== undefined) latest.current.onNearStart?.(aroundNow, isClose);
  }, [first, isClose]);
  // What came may all be in the last row, as steps of the same work.
  const grownBy = props.hasLater ? items : undefined;
  useLayoutEffect(() => {
    if (final !== undefined) latest.current.onNearEnd?.(aroundNow);
  }, [final, grownBy]);

  useImperativeHandle(
    props.ref,
    () => {
      /** Far away it begins near its goal: a long glide shows nothing, and its goal moves as rows are measured. */
      const glideFrom = (goal: number | undefined): void => {
        const [most, now] = [GLIDE * area.clientHeight, area.scrollTop];
        if (goal !== undefined && Math.abs(goal - now) > most)
          v.scrollToOffset(goal + Math.sign(now - goal) * most, { behavior: "auto" });
      };
      return {
        scrollTo(key, options = {}) {
          if (isHidden(area, list)) {
            whenShown.current = () => this.scrollTo(key, options);
            return;
          }
          const { align = "nearest", smooth = false } = options;
          const now = latest.current;
          const index = indexOfKey(now.items.length, (i) => now.keyOf(now.items[i]!), key, v.range?.startIndex);
          if (index < 0) return;
          clearTimeout(arriving.current);
          returning.current = undefined;
          stays.current = false;
          held.current = undefined;
          const where = align === "nearest" ? "auto" : align;
          gliding.current = smooth;
          if (smooth) glideFrom(v.getOffsetForIndex(index, where)?.[0]);
          v.scrollToIndex(index, { align: where, behavior: smooth ? "smooth" : "auto" });
        },
        scrollToEnd({ smooth = false, onJump } = {}) {
          clearTimeout(arriving.current);
          returning.current = undefined;
          held.current = undefined;
          whenShown.current = undefined;
          gliding.current = smooth;
          if (smooth && !isHidden(area, list)) glideFrom(area.scrollTop + toEnd(area));
          else stays.current = latest.current.anchor === "end";
          let isLate = false;
          const jumped = (px: number): void => {
            jumping.current = undefined;
            if (!isLate) return onJump?.(px);
            // The scroll event is still to come, and only after the paint. The engine is not done yet.
            queueMicrotask(() => {
              if (isHidden(area, list)) return;
              flung.current = false;
              stays.current = latest.current.anchor === "end";
              v.scrollOffset = area.scrollTop;
              flushSync(redraw);
              onJump?.(px);
            });
          };
          jumping.current = smooth ? undefined : jumped;
          v.scrollToEnd({ behavior: smooth ? "smooth" : "auto" });
          isLate = true;
          wheel.end();
          setMark.current();
          if (smooth) arriving.current = window.setTimeout(() => stays.current || this.scrollToEnd(), ARRIVE_MS);
        },
        hold(element, up = 0) {
          clearTimeout(arriving.current);
          returning.current = undefined;
          reached.current = undefined;
          held.current = element ? { el: element, y: yNow(element) - up } : undefined;
          stays.current = !element && latest.current.anchor === "end" && endFrom() <= END;
          if (up !== 0) keepHeld();
        },
      };
    },
    [v],
  );

  const render = children as (item: unknown, index: number) => ReactNode;
  return (
    <Fragment>
      {ahead.length > 0 && (
        <div ref={stage} data-drawn-ahead="" aria-hidden="true" inert style={OUT_OF_SIGHT}>
          {ahead.map((index) => (
            <div key={keyOf(items[index]!)} style={ROW}>
              <Content id={keyOf(items[index]!)} item={items[index]!} index={index} render={render} roomOf={roomOf} />
            </div>
          ))}
        </div>
      )}
      {visible.map(({ index, key, start }) => (
        <Row
          key={key}
          id={key}
          index={index}
          count={items.length}
          top={start - offset.current}
          item={items[index]!}
          render={render}
          attach={attach}
          roomOf={roomOf}
          optionId={choice?.optionId(String(key))}
          chosen={choice !== undefined && key === choice.chosen}
        />
      ))}
    </Fragment>
  );
}

const heightNow = (row: Element | undefined): number => (row ? heightOf(row) : 0);

/**
 * Draws what a scroll shows in the same frame. The engine leaves it for later when its timer for the
 * end of a scroll is the first to see the new position.
 */
const scrolled: typeof observeElementOffset = (engine, moved) =>
  observeElementOffset(engine, (px, scrolling) => {
    // Hidden it says 0, and is where it was when it is seen again (see `isAway`).
    const at = isHidden(engine.scrollElement!) ? (engine.scrollOffset ?? px) : px;
    flushSync(() => moved(at, scrolling));
  });

/** The view's size, from the next frame on (see `watchAround`). Hidden, it keeps the one it had. */
const resized: typeof observeElementRect = (engine, changed) => {
  const seen = (rect: { width: number; height: number }): void => {
    if (rect.height > 0) changed(rect);
  };
  const { clientWidth: width, clientHeight: height } = engine.scrollElement!;
  seen({ width, height });
  let stop: void | (() => void);
  const start = requestAnimationFrame(() => (stop = observeElementRect(engine, seen)));
  return () => {
    cancelAnimationFrame(start);
    stop?.();
  };
};

interface ContentProps {
  readonly id: Key;
  readonly index: number;
  readonly item: unknown;
  readonly render: (item: unknown, index: number) => ReactNode;
  readonly roomOf: (key: Key, near: number) => number;
}

interface RowProps extends ContentProps {
  readonly count: number;
  readonly top: number;
  readonly attach: (key: Key, el: HTMLElement) => () => void;
  /** Without it the list has none to choose. */
  readonly optionId: string | undefined;
  readonly chosen: boolean;
}

const Row = memo(function Row(props: RowProps): ReactNode {
  const { id, index, count, top, item, render, roomOf, attach, optionId, chosen } = props;
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => attach(id, el.current!), [id, attach]);
  return (
    <div
      ref={el}
      role={optionId === undefined ? "listitem" : "option"}
      id={optionId}
      aria-selected={optionId === undefined ? undefined : chosen}
      aria-posinset={index + 1}
      aria-setsize={count}
      data-index={index}
      style={{ ...ROW, top }}
    >
      <Content id={id} item={item} index={index} render={render} roomOf={roomOf} />
    </div>
  );
});

/**
 * Apart from the row, so that moving it does not draw its content again. If something in it has to load
 * first, this row keeps its room, and the others are there.
 */
const Content = memo(function Content({ id, item, index, render, roomOf }: ContentProps): ReactNode {
  return (
    <Suspense fallback={<Room id={id} index={index} roomOf={roomOf} />}>
      <Drawn item={item} index={index} render={render} />
    </Suspense>
  );
});

const Drawn = ({ item, index, render }: Pick<ContentProps, "item" | "index" | "render">): ReactNode =>
  render(item, index);

const Room = ({ id, index, roomOf }: Pick<ContentProps, "id" | "index" | "roomOf">): ReactNode => (
  <div style={{ height: roomOf(id, index) }} />
);

const keys = new WeakMap<Element, Key>();

/** The rows the person is in: with the focus, and with the start and the end of the selection. They stay drawn. */
function inUse(list: HTMLElement): Record<"focus" | "first" | "last", Key | undefined> {
  const rowOf = (node: Node | null | undefined): Key | undefined => {
    if (!node || node === list || !list.contains(node)) return undefined;
    let el: Node | null = node;
    while (el && el.parentNode !== list) el = el.parentNode;
    return el instanceof Element ? keys.get(el) : undefined;
  };
  const selection = getSelection();
  const range = selection && !selection.isCollapsed ? selection.getRangeAt(0) : undefined;
  return {
    focus: rowOf(document.activeElement),
    first: rowOf(range?.startContainer),
    last: rowOf(range?.endContainer),
  };
}

const told = new Set<Key>();
const DEVELOPMENT = ((): boolean => {
  try {
    // Written out like this for bundlers to fill in; without one there is no `process` in a browser.
    return process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
})();

/** In development: a height that was given and is not what was drawn. */
function tellOff(key: Key, given: number, px: number): void {
  if (!DEVELOPMENT || told.size >= 10 || told.has(key)) return;
  told.add(key);
  console.warn(
    `VirtualList: row "${key}" was given ${given}px and is ${Math.round(px * 100) / 100}px high. ` +
      "It goes by the item alone: what else the row depends on has to be a field of it.",
  );
}
