import { describe, expect, test } from "bun:test";
import { createMemoryHistory } from "@tanstack/history";
import {
  backTargetOf,
  classify,
  createNavigator,
  defineRoutes,
  resolve,
  RouteError,
  routerHistory,
  slotEntries,
} from "./index";

const routes = defineRoutes(
  {
    home: { path: "/", root: true, title: "Home" },
    agents: { path: "/agents", root: true, slot: "sidebar", title: "Agents" },
    session: { path: "/agents/s/:sessionId", slot: "main", title: (p) => `Session ${p.sessionId}` },
    sessionInfo: { path: "/agents/s/:sessionId/info", slot: "aside", phone: "cover" },
    newSession: { path: "/agents/s/new", slot: "main" },
    settings: { path: "/settings", root: true, slot: "sidebar" },
    general: { path: "/settings/general" },
    files: { path: "/files/*", root: true },
  },
  { overlays: { "new-chat": { title: "New chat" }, confirm: {}, window: { paged: true } } },
);

const names = (url: string) => resolve(routes, url, "sheet").stack.map((e) => e.name);

describe("defineRoutes", () => {
  test("rejects malformed paths", () => {
    expect(() => defineRoutes({ a: { path: "nope" } })).toThrow(RouteError);
    expect(() => defineRoutes({ a: { path: "/a/*/b" } })).toThrow(RouteError);
    expect(() => defineRoutes({ a: { path: "/a/:x/:x" } })).toThrow(RouteError);
    expect(() => defineRoutes({ a: { path: "/a/x:y" } })).toThrow(RouteError);
  });
  test("rejects two routes of the same shape", () => {
    expect(() => defineRoutes({ a: { path: "/a/:x" }, b: { path: "/a/:y" } })).toThrow(/same path shape/);
  });
});

describe("resolve", () => {
  test("the stack is the chain of path prefixes, from the nearest root", () => {
    expect(names("/agents")).toEqual(["agents"]);
    expect(names("/agents/s/42")).toEqual(["agents", "session"]);
    expect(names("/agents/s/42/info")).toEqual(["agents", "session", "sessionInfo"]);
    expect(names("/")).toEqual(["home"]);
  });
  test("a prefix with no route is skipped", () => {
    // `/agents/s` has no route of its own
    const stack = resolve(routes, "/agents/s/42", "sheet").stack;
    expect(stack.map((e) => e.path)).toEqual(["/agents", "/agents/s/42"]);
    expect(stack.map((e) => e.depth)).toEqual([0, 1]);
  });
  test("a static segment beats a parameter", () => {
    expect(names("/agents/s/new")).toEqual(["agents", "newSession"]);
  });
  test("params are decoded and titles computed", () => {
    const top = resolve(routes, "/agents/s/a%20b", "sheet").stack.at(-1);
    expect(top?.params).toEqual({ sessionId: "a b" });
    expect(top?.title).toBe("Session a b");
  });
  test("trailing slashes, double slashes and hashes do not matter", () => {
    expect(names("/agents//s/42/#x")).toEqual(["agents", "session"]);
  });
  test("a splat takes the rest of the path", () => {
    const top = resolve(routes, "/files/a/b/c.txt", "sheet").stack.at(-1);
    expect(top?.name).toBe("files");
    expect(top?.params["*"]).toBe("a/b/c.txt");
  });
  test("an unknown path is notFound, with the prefixes that matched", () => {
    const r = resolve(routes, "/agents/nope", "sheet");
    expect(r.notFound).toBe(true);
    expect(r.stack.map((e) => e.name)).toEqual(["agents"]);
  });
  test("overlays come from the search, unknown ids are dropped", () => {
    const r = resolve(routes, "/agents?sheet=new-chat&sheet=bogus&sheet=confirm", "sheet");
    expect(r.overlays.map((o) => o.id)).toEqual(["new-chat", "confirm"]);
  });
});

describe("classify", () => {
  const s = (url: string) => resolve(routes, url, "sheet").stack;
  test("push, pop, replace, none", () => {
    expect(classify(s("/agents"), s("/agents/s/1"))).toBe("push");
    expect(classify(s("/agents/s/1/info"), s("/agents/s/1"))).toBe("pop");
    expect(classify(s("/agents/s/1"), s("/agents/s/2"))).toBe("replace");
    expect(classify(s("/agents/s/1"), s("/agents/s/1"))).toBe("none");
  });
  test("switching roots is a replace, whatever the depths", () => {
    expect(classify(s("/agents/s/1/info"), s("/settings"))).toBe("replace");
    expect(classify(s("/settings"), s("/agents/s/1/info"))).toBe("replace");
  });
  test("jumping two levels deeper is still a push", () => {
    expect(classify(s("/agents"), s("/agents/s/1/info"))).toBe("push");
  });
});

describe("layout", () => {
  const stack = resolve(routes, "/agents/s/1/info", "sheet").stack;
  test("slots take the deepest entry", () => {
    const slots = slotEntries(stack);
    expect(slots.sidebar?.name).toBe("agents");
    expect(slots.main?.name).toBe("session");
    expect(slots.aside?.name).toBe("sessionInfo");
  });
  test("back target: always the parent on a phone, only a hidden one in split view", () => {
    const [agents, session, info] = stack;
    if (!agents || !session || !info) throw new Error("bad fixture");
    expect(backTargetOf(stack, info, "stack")?.name).toBe("session");
    expect(backTargetOf(stack, info, "split")).toBeUndefined();
    expect(backTargetOf(stack, agents, "stack")).toBeUndefined();
    const general = resolve(routes, "/settings/general", "sheet").stack;
    const g = general[1];
    if (!g) throw new Error("bad fixture");
    // settings is in the sidebar, general in main: no back button in split view
    expect(backTargetOf(general, g, "split")).toBeUndefined();
  });
});

function setup(initial = "/agents", redirect?: (r: { path: string }) => string | undefined) {
  const entries = [initial];
  const history = createMemoryHistory({ initialEntries: entries });
  const nav = createNavigator(routes, { history: routerHistory(history), redirect });
  const at = () => history.location.state.__TSR_index;
  return { history, nav, at, urls: () => entries };
}

describe("navigator", () => {
  test("starts from the history location", () => {
    const { nav } = setup("/agents/s/7");
    expect(nav.getState().stack.map((e) => e.name)).toEqual(["agents", "session"]);
    expect(nav.getState().transition.kind).toBe("initial");
    expect(nav.getState().canGoBack).toBe(false);
  });

  test("what comes before the app's addresses on its host is in the browser's only", () => {
    const history = createMemoryHistory({ initialEntries: ["/app/agents/s/7"] });
    const nav = createNavigator(routes, { history: routerHistory(history, "/app") });
    expect(nav.getState().stack.map((e) => e.name)).toEqual(["agents", "session"]);
    nav.to("session", { sessionId: "9" });
    expect(history.location.pathname).toBe("/app/agents/s/9");
    expect(nav.createHref("/settings")).toBe("/app/settings");
  });

  test("to() builds typed URLs and pushes", () => {
    const { nav, urls } = setup();
    nav.to("session", { sessionId: "9" });
    expect(urls()).toEqual(["/agents", "/agents/s/9"]);
    expect(nav.getState().transition.kind).toBe("push");
    expect(nav.getState().canGoBack).toBe(true);
    expect(nav.href("sessionInfo", { sessionId: "a/b" })).toBe("/agents/s/a%2Fb/info");
    expect(nav.href("agents", {}, { q: "x" })).toBe("/agents?q=x");
  });

  test("navigating to the current URL does nothing", () => {
    const { nav, urls } = setup();
    let calls = 0;
    nav.subscribe(() => calls++);
    nav.navigate("/agents/");
    expect(urls()).toEqual(["/agents"]);
    expect(calls).toBe(0);
  });

  test("up() after a push is a history back, so history does not grow", () => {
    const { nav, at, urls } = setup();
    nav.to("session", { sessionId: "1" });
    expect(nav.up()).toBe(true);
    expect(at()).toBe(0);
    expect(nav.getState().path).toBe("/agents");
    expect(nav.getState().transition).toMatchObject({ kind: "pop", source: "up" });
    expect(urls()).toEqual(["/agents", "/agents/s/1"]); // forward entry kept, as a browser does
  });

  test("up() from a deep link replaces with the parent", () => {
    const { nav, urls } = setup("/agents/s/1/info");
    expect(nav.up()).toBe(true);
    expect(urls()).toEqual(["/agents/s/1"]);
    expect(nav.getState().transition).toMatchObject({ kind: "pop", source: "up" });
    nav.up();
    expect(urls()).toEqual(["/agents"]);
    expect(nav.up()).toBe(false);
  });

  test("up() after a sideways move does not go back to the sibling", () => {
    const { nav, urls } = setup();
    nav.to("session", { sessionId: "1" });
    nav.to("session", { sessionId: "2" });
    nav.up(); // previous entry is session 1, not the parent
    expect(nav.getState().path).toBe("/agents");
    expect(urls()).toEqual(["/agents", "/agents/s/1", "/agents"]);
  });

  test("up({ from }) closes everything above that page", () => {
    const { nav } = setup("/agents/s/1/info");
    const session = nav.getState().stack[1];
    if (!session) throw new Error("bad fixture");
    nav.up({ from: session });
    expect(nav.getState().path).toBe("/agents");
  });

  test("back() is history back while inside the app, otherwise up", () => {
    const { nav } = setup("/agents/s/1");
    nav.back();
    expect(nav.getState().path).toBe("/agents");
    nav.to("settings");
    nav.back();
    expect(nav.getState().path).toBe("/agents");
    expect(nav.getState().transition.source).toBe("back");
  });

  test("backTo() leaves an address only once in the history", () => {
    const { nav, at } = setup();
    nav.to("session", { sessionId: "1" });
    nav.to("settings");
    nav.backTo("/agents/s/1");
    expect(nav.getState().url).toBe("/agents/s/1");
    expect(at()).toBe(1);
    nav.to("settings");
    nav.backTo("/agents/s/2");
    expect(nav.getState().url).toBe("/agents/s/2");
    expect(at()).toBe(2);
  });

  test("browser back and forward are reported as history moves", () => {
    const { nav, history } = setup();
    nav.to("session", { sessionId: "1" });
    history.back();
    expect(nav.getState().transition).toMatchObject({ kind: "pop", source: "history" });
  });

  test("overlays open as history entries and close with back", () => {
    const { nav, at } = setup("/agents/s/1");
    nav.openOverlay("new-chat");
    expect(nav.getState().overlays.map((o) => o.id)).toEqual(["new-chat"]);
    expect(nav.getState().transition.kind).toBe("none"); // the page stack did not move
    nav.openOverlay("confirm");
    expect(nav.getState().url).toBe("/agents/s/1?sheet=new-chat&sheet=confirm");
    nav.closeOverlay();
    expect(nav.getState().overlays.map((o) => o.id)).toEqual(["new-chat"]);
    expect(at()).toBe(1);
    nav.closeOverlay();
    expect(nav.getState().overlays).toEqual([]);
    expect(at()).toBe(0);
  });

  test("an overlay says in the address what it is about", () => {
    const { nav } = setup("/agents");
    nav.openOverlay("confirm", { param: "a:b/c&d" });
    expect(nav.getState().overlays).toMatchObject([{ id: "confirm", param: "a:b/c&d" }]);
    expect(resolve(routes, nav.getState().url, "sheet").overlays[0]?.param).toBe("a:b/c&d");
    nav.closeOverlay();
    expect(nav.getState().url).toBe("/agents");
  });

  test("an overlay with pages stays the same one from page to page, and closes in one step", () => {
    const { nav, at } = setup("/agents");
    nav.openOverlay("window", { param: "a" });
    const [opened] = nav.getState().overlays;
    nav.openOverlay("window", { param: "b", replace: true });
    expect(nav.getState().overlays).toMatchObject([{ key: opened?.key, param: "b" }]);
    nav.openOverlay("confirm");
    nav.closeOverlay();
    nav.closeOverlay({ from: opened });
    expect(nav.getState().url).toBe("/agents");
    expect(at()).toBe(0);
  });

  test("an overlay opened by replacing leaves the ones under it, and adds nothing to the history", () => {
    const { nav, at } = setup("/agents");
    nav.openOverlay("confirm", { replace: true });
    expect(nav.getState().url).toBe("/agents?sheet=confirm");
    expect(at()).toBe(0);
    nav.openOverlay("new-chat");
    nav.openOverlay("confirm", { param: "1", replace: true });
    expect(nav.getState().overlays.map((o) => o.key)).toEqual(["confirm#0", "confirm:1#1"]);
    expect(at()).toBe(1);
  });

  test("an overlay opened from a deep link closes by replacing", () => {
    const { nav, urls } = setup("/agents?sheet=new-chat");
    nav.closeOverlay();
    expect(urls()).toEqual(["/agents"]);
    expect(() => nav.openOverlay("nope")).toThrow(RouteError);
  });

  test("other search params survive overlays", () => {
    const { nav } = setup("/agents?q=x");
    nav.openOverlay("confirm");
    nav.closeOverlay();
    expect(nav.getState().url).toBe("/agents?q=x");
  });

  test("redirects apply to the first URL, to navigate and to history moves", () => {
    const { nav, urls } = setup("/", (r) => (r.path === "/" ? "/agents" : undefined));
    expect(urls()).toEqual(["/agents"]);
    nav.navigate("/");
    expect(urls()).toEqual(["/agents"]);
  });

  test("a redirect loop throws instead of hanging", () => {
    expect(() =>
      createNavigator(routes, {
        history: routerHistory(createMemoryHistory()),
        redirect: (r) => (r.path === "/" ? "/agents" : r.path === "/agents" ? "/" : undefined),
      }),
    ).toThrow(/redirects/);
  });

  test("parentOf only answers for pages still in the stack", () => {
    const { nav } = setup("/agents/s/1");
    const top = nav.getState().stack[1];
    if (!top) throw new Error("bad fixture");
    expect(nav.parentOf(top)?.name).toBe("agents");
    nav.up();
    expect(nav.parentOf(top)).toBeUndefined();
  });

  test("dispose stops listening", () => {
    const { nav, history } = setup();
    nav.to("session", { sessionId: "1" });
    nav.dispose();
    history.back();
    expect(nav.getState().path).toBe("/agents/s/1");
  });

  test("seq increases on every move", () => {
    const { nav } = setup();
    const a = nav.getState().seq;
    nav.to("settings");
    expect(nav.getState().seq).toBeGreaterThan(a);
  });
});
