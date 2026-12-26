import type { RouterHistory } from "@tanstack/history";

/**
 * What the navigator needs of a history, and the one adapter there is: for those of @tanstack/history, which has
 * the browser's, one in the hash and one in memory.
 */

export interface HistoryState {
  /** Position in this tab's history since the app loaded; 0 means there is nothing of ours to go back to. */
  readonly idx: number;
  /** The URL this entry was pushed from, so "up" can tell whether going back lands on the parent. */
  readonly from?: string | undefined;
}

export interface HistoryLocation {
  readonly url: string;
  readonly state: HistoryState | null;
}

/** What the adapter knows about a change it reports. */
export interface HistoryChange {
  /** The browser has already animated this move itself, as Safari does for its edge swipe. */
  readonly animated?: boolean | undefined;
}

export interface HistoryAdapter {
  read(): HistoryLocation;
  push(url: string, state: HistoryState): void;
  replace(url: string, state: HistoryState): void;
  /** Goes back one entry, or `steps` at once. It may land later, as a browser does; `listen` reports the landing. */
  back(steps?: number): void;
  /** Called when the location changes from outside: browser back and forward, or `back()`. */
  listen(listener: (change?: HistoryChange) => void): () => void;
  /** The `href` an anchor should carry for an app URL. */
  createHref(url: string): string;
}

const KEY = "__veynodeStack";

/**
 * Such a history as the stack's. It may be a router's own: both then always see the same page. `base`: what comes before
 * the app's addresses on its host, such as `/app`, which the stack knows nothing of.
 */
export function routerHistory(history: RouterHistory, base = ""): HistoryAdapter {
  const stateOf = () => (history.location.state as { [KEY]?: HistoryState })[KEY] ?? null;
  let last = stateOf();
  let own = false;
  const write = (how: "push" | "replace", url: string, state: HistoryState) => {
    last = state;
    own = true;
    // Writes that wait for the browser are merged into one: closing an overlay and going on are two.
    history.flush();
    history[how](url, { ...(how === "replace" && history.location.state), [KEY]: state });
    own = false;
  };
  return {
    read: () => ({ url: history.location.pathname.slice(base.length) + history.location.search, state: stateOf() }),
    push: (url, state) => write("push", base + url, state),
    replace: (url, state) => write("replace", base + url, state),
    back: (steps = 1) => {
      // The router writes to the browser a moment late; a back must not overtake that.
      history.flush();
      history.go(-steps);
    },
    listen: (listener) => {
      let animated = false;
      const onPop = (e: PopStateEvent) => (animated = e.hasUAVisualTransition);
      const page = typeof window === "undefined" ? undefined : window;
      page?.addEventListener("popstate", onPop, { capture: true });
      const unsubscribe = history.subscribe(({ location, action }) => {
        if (own) return;
        // The router replaced the page itself, as a redirect in a loader does: same place in the history.
        if (action.type === "REPLACE" && stateOf() === null && last !== null) write("replace", location.href, last);
        last = stateOf();
        listener({ animated });
        last = stateOf();
        animated = false;
      });
      return () => {
        page?.removeEventListener("popstate", onPop, { capture: true });
        unsubscribe();
      };
    },
    createHref: (url) => history.createHref(base + url),
  };
}
