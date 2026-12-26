/**
 * The navigator: the one owner of navigation. Its state is a pure function of the history
 * location, so the URL is the only source of truth and there is no stack to keep in step.
 */
import type { HistoryAdapter, HistoryState } from "./history";
import { type Entry, type OverlayEntry, overlayValue, type Resolved, resolve } from "./match";
import { buildPath, type Params, type ParamNames, type RouteConfig, RouteError, type RouteTable } from "./routes";
import { classify, type TransitionKind } from "./transition";
import { joinUrl, normalizeUrl, type SearchInit, splitUrl, toSearch } from "./url";

/** What started a move. Views use it to decide on animation; the stack itself never depends on it. */
export type NavigationSource = "initial" | "push" | "replace" | "up" | "back" | "history";

export interface Transition {
  readonly kind: TransitionKind;
  readonly source: NavigationSource;
  /** `undefined` leaves the choice to the view (it may skip animating a browser's own back gesture). */
  readonly animate: boolean | undefined;
  /** The stack before this move. */
  readonly from: readonly Entry[];
}

export interface StackState extends Resolved {
  readonly url: string;
  /** Increases with every move; a view can key effects on it. */
  readonly seq: number;
  /** History position; above 0 means `back()` stays inside the app. */
  readonly index: number;
  readonly canGoBack: boolean;
  readonly transition: Transition;
}

export interface NavigateOptions {
  readonly replace?: boolean | undefined;
  readonly animate?: boolean | undefined;
}

export interface ToOptions extends NavigateOptions {
  readonly search?: SearchInit | undefined;
}

export interface UpOptions {
  readonly animate?: boolean | undefined;
  /** Go up from this page instead of from the top one, closing everything above it. */
  readonly from?: Entry | undefined;
}

type RouteName<R> = Extract<keyof R, string>;
type PathOf<R, K extends keyof R> = R[K] extends { readonly path: infer P extends string } ? P : string;
type NoParams<P extends string> = [ParamNames<P>] extends [never] ? true : false;
type HrefArgs<P extends string> =
  NoParams<P> extends true ? [params?: Params<P>, search?: SearchInit] : [params: Params<P>, search?: SearchInit];
type ToArgs<P extends string> =
  NoParams<P> extends true ? [params?: Params<P>, options?: ToOptions] : [params: Params<P>, options?: ToOptions];

export interface Navigator<R extends Record<string, RouteConfig> = Record<string, RouteConfig>> {
  readonly table: RouteTable<R>;
  getState(): StackState;
  subscribe(listener: () => void): () => void;
  /** The URL of a route, with typed parameters. */
  href<K extends RouteName<R>>(name: K, ...args: HrefArgs<PathOf<R, K>>): string;
  /** Goes to a route, with typed parameters. */
  to<K extends RouteName<R>>(name: K, ...args: ToArgs<PathOf<R, K>>): void;
  navigate(url: string, options?: NavigateOptions): void;
  /**
   * Goes to the parent page. When the history entry before this one is the parent, this is a
   * browser back, so history does not grow; otherwise (a deep link) the URL is replaced.
   * Returns false when there is no parent.
   */
  up(options?: UpOptions): boolean;
  /** Browser back while it stays inside the app; otherwise `up()`. */
  back(options?: { readonly animate?: boolean | undefined }): void;
  /** Goes back to an address: a browser back when the entry before this one is it, otherwise it takes this one's place. */
  backTo(url: string): void;
  /** Begins anew at an address: it goes back over all the app's entries at once, and that one takes the place of the first. */
  reset(url: string): void;
  /**
   * Opens an overlay on top of the current page. It is a history entry, so Back closes it. `param`: what it is about.
   * `replace`: it takes the place of the top overlay, if there is one, and is no history entry of its own.
   */
  openOverlay(id: string, options?: NavigateOptions & { readonly param?: string | undefined }): void;
  /** Closes the top overlay. With `from`, only while that one is on top, so a double tap closes one. */
  closeOverlay(options?: { readonly from?: OverlayEntry | undefined }): void;
  /** The page an entry stands on, if the entry is still in the stack. */
  parentOf(entry: Entry): Entry | undefined;
  createHref(url: string): string;
  /** The page `navigate(url)` would show on top, without going there. */
  pageAt(url: string): Entry | undefined;
  dispose(): void;
}

export interface NavigatorOptions {
  readonly history: HistoryAdapter;
  /** The search parameter that lists open overlays. Default `"sheet"`. */
  readonly overlayParam?: string | undefined;
  /** Maps a URL to another one before it is shown, such as `/` to `/agents`. */
  readonly redirect?: ((resolved: Resolved) => string | undefined) | undefined;
}

const MAX_REDIRECTS = 8;
/** A browser back that has not landed by now never will; navigation must not wait for it forever. */
const LANDING_TIMEOUT_MS = 1000;

export function createNavigator<R extends Record<string, RouteConfig>>(
  table: RouteTable<R>,
  options: NavigatorOptions,
): Navigator<R> {
  const history = options.history;
  const overlayParam = options.overlayParam ?? "sheet";
  const listeners = new Set<() => void>();
  let seq = 0;

  /**
   * A browser back returns at once and lands later. A push made in between would be undone by the
   * landing, and a second back would go one page too far, so every move made while one is on its
   * way waits here and is then judged against the state it finds.
   */
  let pending: { readonly source: NavigationSource; readonly animate: boolean | undefined } | null = null;
  let landing: ReturnType<typeof setTimeout> | undefined;
  const waiting: (() => void)[] = [];
  const settled = (): typeof pending => {
    const cause = pending;
    pending = null;
    clearTimeout(landing);
    return cause;
  };
  const drain = (): void => {
    while (pending === null) {
      const next = waiting.shift();
      if (!next) return;
      next();
    }
  };
  /** Runs `move` now, or once the back that is on its way has landed. */
  const inTurn = (move: () => void): void => {
    if (pending === null) move();
    else waiting.push(move);
  };

  const resolveUrl = (url: string): Resolved => resolve(table, url, overlayParam);

  /** The URL to show for `url` after redirects, or `url` itself. */
  const settle = (url: string): string => {
    let current = normalizeUrl(url);
    for (let hops = 0; hops < MAX_REDIRECTS; hops++) {
      const target = options.redirect?.(resolveUrl(current));
      if (target === undefined) return current;
      const next = normalizeUrl(target);
      if (next === current) return current;
      current = next;
    }
    throw new RouteError(`More than ${MAX_REDIRECTS} redirects starting at "${url}"`);
  };

  const snapshot = (source: NavigationSource, animate: boolean | undefined, from: readonly Entry[]): StackState => {
    const location = history.read();
    const resolved = resolveUrl(location.url);
    const index = location.state?.idx ?? 0;
    const kind: TransitionKind = source === "initial" ? "initial" : classify(from, resolved.stack);
    return {
      ...resolved,
      url: joinUrl(resolved.path, resolved.search),
      seq: seq++,
      index,
      canGoBack: index > 0,
      transition: { kind, source, animate, from },
    };
  };

  // Give the first entry a normal URL and a history index.
  {
    const location = history.read();
    const url = settle(location.url);
    if (location.state === null || url !== location.url) {
      history.replace(url, location.state ?? { idx: 0 });
    }
  }
  let state = snapshot("initial", false, []);

  const emit = (): void => {
    for (const listener of [...listeners]) listener();
  };

  const commit = (source: NavigationSource, animate: boolean | undefined): void => {
    state = snapshot(source, animate, state.stack);
    emit();
  };

  const go = (url: string, replace: boolean, source: NavigationSource, animate: boolean | undefined): void => {
    const target = settle(url);
    if (target === state.url) return;
    const current = history.read().state ?? { idx: state.index };
    if (replace) history.replace(target, current);
    else history.push(target, { idx: state.index + 1, from: state.url });
    commit(source, animate);
  };

  const goBack = (source: NavigationSource, animate: boolean | undefined, steps = 1): void => {
    pending = { source, animate };
    landing = setTimeout(() => {
      settled();
      drain();
    }, LANDING_TIMEOUT_MS);
    history.back(steps);
  };

  const unlisten = history.listen((change) => {
    const location = history.read();
    const url = settle(location.url);
    // An entry without our state is new: a plain `#` link or the address bar put it on top of this one.
    if (location.state === null || url !== location.url) {
      history.replace(url, location.state ?? { idx: state.index + 1, from: state.url });
    }
    const cause = settled();
    if (cause) commit(cause.source, cause.animate);
    else commit("history", change?.animated ? false : undefined);
    drain();
  });

  const previousIs = (url: string, compare: "path" | "url"): boolean => {
    const s: HistoryState | null = history.read().state;
    if (s === null || s.idx === 0 || s.from === undefined) return false;
    return compare === "path" ? splitUrl(s.from).path === splitUrl(url).path : s.from === url;
  };

  const href = (name: string, params?: Readonly<Record<string, string>>, search?: SearchInit): string => {
    const route = table.byName.get(name);
    if (!route) throw new RouteError(`No route named "${name}"`);
    return joinUrl(buildPath(route, params), toSearch(search));
  };

  const up = (opts?: UpOptions): boolean => {
    const base = opts?.from ? state.stack.find((e) => e.key === opts.from?.key) : state.stack.at(-1);
    if (!base || base.depth === 0) return false;
    const parent = state.stack[base.depth - 1];
    if (!parent) return false;
    if (previousIs(parent.path, "path")) goBack("up", opts?.animate);
    else go(parent.path, true, "up", opts?.animate);
    return true;
  };

  const backTo = (url: string): void => {
    if (previousIs(url, "url")) goBack("back", undefined);
    else go(url, true, "replace", undefined);
  };

  const reset = (url: string): void => {
    const begin = () => go(url, true, "replace", false);
    if (state.index === 0) return begin();
    // Before any move that waits already. Should the back never land, this takes the place of the page there is.
    waiting.unshift(begin);
    goBack("replace", false, state.index);
  };

  const closeOverlay = (from?: OverlayEntry): void => {
    const top = state.overlays.at(-1);
    if (!top || (from && from.key !== top.key)) return;
    const params = new URLSearchParams(state.search);
    const open = params.getAll(overlayParam);
    params.delete(overlayParam);
    for (const id of open.slice(0, -1)) params.append(overlayParam, id);
    backTo(joinUrl(state.path, params.toString()));
  };

  const navigator: Navigator<Record<string, RouteConfig>> = {
    table,
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    href: (name: string, params?: Readonly<Record<string, string>>, search?: SearchInit) => href(name, params, search),
    to: (name: string, params?: Readonly<Record<string, string>>, opts?: ToOptions) => {
      const url = href(name, params, opts?.search);
      inTurn(() => go(url, opts?.replace ?? false, opts?.replace ? "replace" : "push", opts?.animate));
    },
    navigate: (url, opts) =>
      inTurn(() => go(url, opts?.replace ?? false, opts?.replace ? "replace" : "push", opts?.animate)),
    up: (opts) => {
      if (pending === null) return up(opts);
      // The page to leave is the one on top now, not whatever is on top after the landing.
      const from = opts?.from ?? state.stack.at(-1);
      waiting.push(() => void up({ ...opts, from }));
      return from !== undefined && from.depth > 0;
    },
    back: (opts) =>
      inTurn(() => {
        if (state.index > 0) goBack("back", opts?.animate);
        else up(opts);
      }),
    backTo: (url) => inTurn(() => backTo(normalizeUrl(url))),
    reset: (url) => inTurn(() => reset(url)),
    openOverlay: (id, opts) => {
      if (!Object.hasOwn(table.overlays, id)) throw new RouteError(`No overlay named "${id}"`);
      inTurn(() => {
        const params = new URLSearchParams(state.search);
        const open = opts?.replace ? params.getAll(overlayParam).slice(0, -1) : params.getAll(overlayParam);
        params.delete(overlayParam);
        for (const value of [...open, overlayValue(id, opts?.param)]) params.append(overlayParam, value);
        const replace = opts?.replace ?? false;
        go(joinUrl(state.path, params.toString()), replace, replace ? "replace" : "push", opts?.animate);
      });
    },
    closeOverlay: (opts) => inTurn(() => closeOverlay(opts?.from)),
    parentOf: (entry) => (state.stack[entry.depth]?.key === entry.key ? state.stack[entry.depth - 1] : undefined),
    createHref: (url) => history.createHref(normalizeUrl(url)),
    pageAt: (url) => resolveUrl(settle(url)).stack.at(-1),
    dispose: () => {
      unlisten();
      settled();
      waiting.length = 0;
      listeners.clear();
    },
  };
  return navigator as unknown as Navigator<R>;
}
