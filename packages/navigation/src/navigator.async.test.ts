/**
 * A browser's `history.back()` returns at once and lands later, with a popstate. Anything the app
 * does in between must wait for it, or it is applied to the wrong entry and undone by the landing.
 * `createMemoryHistory` lands at once, so these cases need a history that behaves like a browser.
 */
import { describe, expect, test } from "bun:test";
import { createBrowserHistory, createMemoryHistory } from "@tanstack/history";
import { createNavigator, defineRoutes, type HistoryAdapter, type HistoryChange, routerHistory } from "./index";

const routes = defineRoutes(
  {
    agents: { path: "/agents", root: true },
    session: { path: "/agents/s/:id" },
    info: { path: "/agents/s/:id/info" },
    settings: { path: "/settings", root: true },
  },
  { overlays: { create: {}, confirm: {} } },
);

/** Memory history whose `back()` lands when the test says so. */
function browserLike(initial: string) {
  const entries = [initial];
  const router = createMemoryHistory({ initialEntries: entries });
  const memory = routerHistory(router);
  const listeners = new Set<(change?: HistoryChange) => void>();
  let waiting = 0;
  const steps: number[] = [];
  const history: HistoryAdapter = {
    ...memory,
    back: (by = 1) => {
      waiting++;
      steps.push(by);
    },
    listen: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    history,
    router,
    entries,
    get waiting() {
      return waiting;
    },
    /** The traversals asked for so far land, one popstate each. */
    land(change?: HistoryChange) {
      while (waiting > 0) {
        waiting--;
        memory.back(steps.shift());
        for (const l of [...listeners]) l(change);
      }
    },
    /** Something other than the navigator changed the URL (a plain `<a href="#/x">`, the address bar). */
    outside(url: string) {
      router.push(url);
      for (const l of [...listeners]) l();
    },
  };
}

describe("while a browser back is on its way", () => {
  test("closing an overlay and going somewhere ends up there", () => {
    const h = browserLike("/agents");
    const nav = createNavigator(routes, { history: h.history });
    nav.openOverlay("create");
    nav.closeOverlay(); // the submit handler of a sheet:
    nav.to("session", { id: "9" }); // close, then open what was made
    h.land();
    expect(nav.getState().url).toBe("/agents/s/9");
    expect(nav.getState().overlays).toEqual([]);
    expect(h.entries).toEqual(["/agents", "/agents/s/9"]);
  });

  test("going up and then replacing or switching tab lands on the last one asked for", () => {
    const h = browserLike("/agents");
    const nav = createNavigator(routes, { history: h.history });
    nav.to("session", { id: "1" });
    nav.up();
    nav.to("settings", undefined, { replace: true });
    h.land();
    expect(nav.getState().url).toBe("/settings");
  });

  test("a second tap on a back button does not go back twice", () => {
    const h = browserLike("/agents");
    const nav = createNavigator(routes, { history: h.history });
    nav.to("session", { id: "1" });
    nav.to("info", { id: "1" });
    const page = nav.getState().stack.at(-1);
    nav.up({ from: page });
    nav.up({ from: page });
    h.land();
    expect(nav.getState().url).toBe("/agents/s/1");
  });

  test("beginning anew leaves no page to go back to, and what was asked for meanwhile comes after it", () => {
    const h = browserLike("/agents");
    const nav = createNavigator(routes, { history: h.history });
    nav.to("session", { id: "1" });
    nav.to("info", { id: "1" });
    nav.openOverlay("create");
    nav.reset("/settings");
    nav.navigate("/agents/s/2");
    expect(h.waiting).toBe(1);
    h.land();
    expect(nav.getState()).toMatchObject({ url: "/agents/s/2", index: 1 });
    nav.back();
    h.land();
    expect(nav.getState()).toMatchObject({ url: "/settings", index: 0, canGoBack: false });
  });

  test("closing twice closes one overlay per call and nothing below them", () => {
    const h = browserLike("/agents");
    const nav = createNavigator(routes, { history: h.history });
    nav.to("session", { id: "1" });
    nav.openOverlay("create");
    nav.closeOverlay();
    nav.closeOverlay();
    h.land();
    expect(nav.getState().url).toBe("/agents/s/1");
  });

  test("a landing that never comes does not freeze navigation", async () => {
    const h = browserLike("/agents");
    const nav = createNavigator(routes, { history: h.history });
    nav.to("session", { id: "1" });
    nav.up();
    nav.to("settings");
    expect(nav.getState().url).toBe("/agents/s/1");
    await new Promise((r) => setTimeout(r, 1100));
    expect(nav.getState().url).toBe("/settings");
  });
});

test("closing an overlay and going on are two writes to the browser", () => {
  const writes: string[] = [];
  const write = (how: string) => (_state: unknown, _title: string, url?: string) =>
    void (url && writes.push(`${how} ${url}`));
  const window = {
    location: { pathname: "/agents", search: "?sheet=create", hash: "" },
    history: { state: null, pushState: write("push"), replaceState: write("replace") },
    addEventListener() {},
  };
  const history = createBrowserHistory({ window });
  const nav = createNavigator(routes, { history: routerHistory(history) });
  history.flush();
  writes.length = 0;
  nav.closeOverlay(); // a deep link: there is nothing to go back to
  nav.to("session", { id: "1" });
  history.flush();
  expect(writes).toEqual(["replace /agents", "push /agents/s/1"]);
});

describe("moves the browser makes", () => {
  test("a move the browser has already animated is not animated again", () => {
    const h = browserLike("/agents");
    const nav = createNavigator(routes, { history: h.history });
    nav.to("session", { id: "1" });
    h.history.back(); // Safari's edge swipe
    h.land({ animated: true });
    expect(nav.getState().transition).toMatchObject({ kind: "pop", source: "history", animate: false });
  });

  test("a URL set from outside is a new entry, with the page before it to go back to", () => {
    const h = browserLike("/agents");
    const nav = createNavigator(routes, { history: h.history });
    h.outside("/agents/s/5");
    expect(nav.getState()).toMatchObject({ url: "/agents/s/5", index: 1, canGoBack: true });
    nav.up();
    h.land();
    expect(nav.getState().url).toBe("/agents");
    expect(h.router.location.state.__TSR_index).toBe(0);
  });
});
