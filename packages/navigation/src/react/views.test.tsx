/**
 * The React views in a simulated browser: what is mounted, what has focus, which animations are
 * left running. happy-dom has neither layout nor the Web Animations API, so animations are fakes
 * the test finishes itself.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { ReactNode } from "react";
import type { Root } from "react-dom/client";
import type { OverlayHostProps } from "./index";
import { createMemoryHistory } from "@tanstack/history";
import { createNavigator, defineRoutes, type HistoryAdapter, type HistoryChange, routerHistory } from "../index";

// React and the views look for a DOM when they load, so they are imported once there is one.
let React: typeof import("react");
let act: typeof import("react").act;
let createRoot: typeof import("react-dom/client").createRoot;
let ui: typeof import("./index");
let installKeyboard: typeof import("@veynode/keyboard").installKeyboard;

class FakeAnimation {
  state: "running" | "finished" | "canceled" = "running";
  readonly finished: Promise<void>;
  private resolve!: () => void;
  private reject!: (e: unknown) => void;
  constructor(
    readonly el: Element,
    readonly frames: Keyframe[],
    readonly options: KeyframeAnimationOptions,
  ) {
    this.finished = new Promise((res, rej) => {
      this.resolve = res;
      this.reject = rej;
    });
    this.finished.catch(() => {});
  }
  finish(): void {
    if (this.state !== "running") return;
    this.state = "finished";
    this.resolve();
  }
  cancel(): void {
    if (this.state === "running") this.reject(new Error("canceled"));
    this.state = "canceled";
  }
  /** Still holds the element at its last frame, as `fill: "forwards"` does until it is cancelled. */
  get holds(): boolean {
    return this.state !== "canceled" && (this.state === "running" || this.options.fill === "forwards");
  }
}
let animations: FakeAnimation[] = [];
const on = (el: Element | null): FakeAnimation[] => animations.filter((a) => a.el === el);

beforeAll(async () => {
  GlobalRegistrator.register({ url: "https://app.test/", width: 402, height: 714 });
  (globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
  React = await import("react");
  act = React.act;
  ({ createRoot } = await import("react-dom/client"));
  ui = await import("./index");
  ({ installKeyboard } = await import("@veynode/keyboard"));
  Element.prototype.animate = function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
    const a = new FakeAnimation(this, frames, options);
    animations.push(a);
    return a as unknown as Animation;
  } as unknown as typeof Element.prototype.animate;
  Element.prototype.getAnimations = function (this: Element) {
    return on(this).filter((a) => a.holds) as unknown as Animation[];
  };
});
afterAll(async () => {
  await GlobalRegistrator.unregister();
});

/** Memory history whose back lands only when told to, like a browser's. */
function lateHistory(initial: string) {
  const memory = routerHistory(createMemoryHistory({ initialEntries: [initial] }));
  let listener: (change?: HistoryChange) => void = () => {};
  let waiting = 0;
  const history: HistoryAdapter = {
    ...memory,
    back: () => void waiting++,
    listen: (l) => {
      listener = l;
      return () => {};
    },
  };
  return {
    history,
    land: () => {
      while (waiting > 0) {
        waiting--;
        memory.back();
        listener();
      }
    },
  };
}

function Agents(): ReactNode {
  return (
    <>
      <button id="open">open</button>
      <ui.Link id="link" to="/agents/s/1" prepare>
        one
      </ui.Link>
    </>
  );
}
function Session(): ReactNode {
  return (
    <>
      <ui.PageScroll id="rows" anchor="end" />
      <textarea id="composer" />
    </>
  );
}
function Search(): ReactNode {
  return <input id="query" autoFocus />;
}
function Create(): ReactNode {
  return <input id="name" autoFocus />;
}
function Confirm(props: { close: () => void }): ReactNode {
  return (
    <button id="ok" onClick={props.close}>
      ok
    </button>
  );
}
/** Where the screen around the picture was when the picture was there to measure itself. */
let foundAt: string | undefined;
function Picture(props: { closing: boolean; onGone: () => void }): ReactNode {
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useLayoutEffect(() => {
    foundAt = ref.current?.parentElement?.parentElement?.style.top;
  }, []);
  return <button ref={ref} id="picture" data-closing={props.closing} onClick={props.onGone} />;
}
const routes = defineRoutes(
  {
    agents: { path: "/agents", root: true, slot: "list", title: "Agents", view: Agents },
    session: { path: "/agents/s/:id", title: "Session", view: Session },
    search: { path: "/agents/search", title: "Search", view: Search },
  },
  {
    overlays: {
      create: { title: "Create", view: Create },
      confirm: { title: "Confirm", view: Confirm },
      picture: { title: "Picture", view: Picture, bare: true },
    },
  },
);

let root: Root | undefined;
let box: HTMLElement;
const $ = <E extends HTMLElement = HTMLElement>(q: string): E => {
  const el = document.querySelector<E>(q);
  if (!el) throw new Error(`nothing matches ${q}`);
  return el;
};
/** What has focus, as text: a failed comparison of DOM nodes prints the whole document. */
const focused = (): string => {
  const el = document.activeElement;
  return el?.id || el?.getAttribute("data-stack-page") || el?.getAttribute("role") || el?.tagName || "nothing";
};
const page = (name: string): HTMLElement => $(`[data-stack-page="${name}"]`);

async function mount(mode: "stack" | "split" = "stack", initial = "/agents", host: OverlayHostProps = {}) {
  const late = lateHistory(initial);
  const navigator = createNavigator(routes, { history: late.history });
  const { StackProvider, StackView, SplitView, OverlayHost } = ui;
  await act(async () => {
    root = createRoot(box);
    root.render(
      <StackProvider navigator={navigator as never} mode={mode} keyboard={false}>
        {mode === "stack" ? (
          <StackView />
        ) : (
          <SplitView
            layout={(slots) => (
              <>
                {slots["list"]}
                {slots["main"]}
              </>
            )}
          />
        )}
        <OverlayHost {...host} />
      </StackProvider>,
    );
  });
  return { navigator, land: () => act(async () => late.land()) };
}
const go = (run: () => void) => act(async () => run());
const settle = () => act(async () => animations.forEach((a) => a.finish()));

beforeEach(() => {
  animations = [];
  document.body.innerHTML = "";
  box = document.createElement("div");
  document.body.append(box);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
});

describe("StackView", () => {
  test("keeps the pages below mounted, unseen and out of reach", async () => {
    const { navigator } = await mount();
    await go(() => navigator.to("session", { id: "1" }));
    await settle();
    expect(page("agents").hasAttribute("inert")).toBe(true);
    expect(page("agents").style.opacity).toBe("0");
    expect(page("session").hasAttribute("inert")).toBe(false);
  });

  test("a page is built while its link is pressed, and goes again without a click", async () => {
    jest.useFakeTimers();
    try {
      const { navigator } = await mount();
      const press = (type: string, clientY = 0) =>
        go(() => $("#link").dispatchEvent(new PointerEvent(type, { bubbles: true, clientY })));
      const pass = (ms: number) => go(() => jest.advanceTimersByTime(ms));
      const built = () => document.querySelector('[data-stack-page="session"]');
      // A finger that scrolls the list.
      await press("pointerdown");
      await press("pointermove", 9);
      await pass(1000);
      expect(built() === null).toBe(true);
      // One that is held, and then lifted elsewhere.
      await press("pointerdown");
      await pass(50);
      expect(page("session").style.visibility).toBe("hidden");
      expect(page("session").hasAttribute("inert")).toBe(true);
      await press("pointerup");
      await pass(1000);
      expect(built() === null).toBe(true);
      await press("pointerdown");
      await pass(50);
      const before = built();
      await press("pointerup");
      await go(() => $("#link").click());
      expect(navigator.getState().path).toBe("/agents/s/1");
      await settle();
      await pass(1000);
      expect(built() === before).toBe(true);
      expect(page("session").hasAttribute("inert")).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  test("a field that asks for focus when its page opens keeps it", async () => {
    const { navigator } = await mount();
    await go(() => navigator.to("search"));
    expect(focused()).toBe("query");
  });

  test("going back returns focus to what opened the page, but never to a text field", async () => {
    const { navigator, land } = await mount();
    $("#open").focus();
    await go(() => navigator.to("session", { id: "1" }));
    expect(focused()).toBe("session");
    await go(() => void navigator.up());
    await land();
    expect(focused()).toBe("open");
  });

  test("a page opened again while it is still leaving is not left off screen", async () => {
    const { navigator, land } = await mount();
    await go(() => navigator.to("session", { id: "1" }));
    await settle();
    await go(() => void navigator.up());
    await land();
    const leaving = on(page("session")).filter((a) => a.options.fill === "forwards");
    expect(leaving.length).toBe(1);
    await go(() => navigator.to("session", { id: "1" })); // tapped again mid-animation
    await settle();
    expect(on(page("session")).filter((a) => a.holds).length).toBe(0);
  });

  test("a tap at the edge is left to what is under it; only a sideways drag is a swipe", async () => {
    const { navigator } = await mount();
    await go(() => navigator.to("session", { id: "1" }));
    await settle();
    const captured: number[] = [];
    $("[data-stack-view]").setPointerCapture = (id) => void captured.push(id);
    const pointer = (type: string, clientX: number, clientY: number) =>
      go(
        () =>
          void page("session").dispatchEvent(
            new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: "touch", clientX, clientY }),
          ),
      );
    await pointer("pointerdown", 12, 40);
    await pointer("pointermove", 15, 42);
    await pointer("pointerup", 15, 42);
    await pointer("pointerdown", 12, 40);
    await pointer("pointermove", 20, 120); // a scroll that begins at the edge
    await pointer("pointermove", 200, 120);
    await pointer("pointerup", 200, 120);
    expect(captured).toEqual([]);
    expect(page("session").style.transform).toBe("");
    await pointer("pointerdown", 12, 40);
    await pointer("pointermove", 60, 44);
    expect(captured).toEqual([1]);
    expect(page("session").style.transform).toBe("translateX(48px)");
  });

  test("the page behind stays put until it is out of view, and is then free for the finger", async () => {
    const { navigator } = await mount();
    await go(() => navigator.to("session", { id: "1" }));
    const behind = on(page("agents")).at(-1);
    behind?.finish(); // the browser is done with it, React has not rendered yet
    expect(page("agents").style.opacity).not.toBe("0");
    expect(behind?.holds).toBe(true);
    await settle();
    expect(page("agents").style.opacity).toBe("0");
    expect(on(page("agents")).some((a) => a.holds)).toBe(false);
  });

  test("a finger that goes sideways from the edge is kept from the browser's scrolling, one that goes down is not", async () => {
    const { navigator } = await mount();
    await go(() => navigator.to("session", { id: "1" }));
    await settle();
    const rows = $("#rows");
    /** Whether the browser is told not to scroll, as the finger goes from the edge to there. */
    const kept = async (clientX: number, clientY: number): Promise<boolean> => {
      const at = { bubbles: true, pointerId: 1, pointerType: "touch" };
      const move = new Event("touchmove", { bubbles: true, cancelable: true });
      Object.defineProperty(move, "touches", { value: [{ clientX, clientY }] });
      await act(async () => {
        rows.dispatchEvent(new PointerEvent("pointerdown", { ...at, clientX: 12, clientY: 40 }));
        rows.dispatchEvent(new PointerEvent("pointermove", { ...at, clientX, clientY }));
        rows.dispatchEvent(move);
        rows.dispatchEvent(new PointerEvent("pointercancel", { ...at, clientX, clientY }));
      });
      await settle();
      return move.defaultPrevented;
    };
    // Before it counts as a swipe already: the browser decides with the first move.
    expect(await kept(17, 41)).toBe(true);
    expect(await kept(40, 42)).toBe(true);
    expect(await kept(14, 80)).toBe(false);
    rows.style.touchAction = "none";
    expect(await kept(40, 42)).toBe(false);
  });

  test("a completed swipe holds both pages where the finger left them until the move lands", async () => {
    const { navigator, land } = await mount();
    await go(() => navigator.to("session", { id: "1" }));
    await settle();
    const view = $("[data-stack-view]");
    view.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 400,
        bottom: 700,
        width: 400,
        height: 700,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    const pointer = (type: string, clientX: number, target: Element = page("session")) =>
      go(() => {
        target.dispatchEvent(
          new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: "touch", clientX, clientY: 300 }),
        );
      });
    await pointer("pointerdown", 4);
    await pointer("pointermove", 300);
    await pointer("pointerup", 300);
    await settle(); // the finger is up and the pages have run to the end
    // The back has been asked for but has not landed: the old page must still be off to the side.
    expect(navigator.getState().stack.at(-1)?.name).toBe("session");
    expect(on(page("session")).some((a) => a.holds)).toBe(true);
    expect(page("agents").style.opacity).toBe("");
    await land();
    expect(navigator.getState().url).toBe("/agents");
    expect(document.querySelectorAll('[data-stack-page="session"]').length).toBe(0);
    expect(on(page("agents")).some((a) => a.holds)).toBe(false);
    expect(page("agents").style.transform).toBe("");
  });
});

describe("the keyboard", () => {
  for (const mode of ["stack", "split"] as const) {
    test(`pages end above it with no CSS from the app (${mode})`, async () => {
      const viewport = Object.assign(new EventTarget(), {
        width: 402,
        height: 714,
        offsetTop: 0,
        offsetLeft: 0,
        scale: 1,
      });
      Object.defineProperty(window, "visualViewport", { value: viewport, configurable: true });
      Object.defineProperty(document.documentElement, "clientWidth", { value: 402, configurable: true });
      const measure = HTMLElement.prototype.getBoundingClientRect;
      HTMLElement.prototype.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          right: 402,
          bottom: 714,
          width: 402,
          height: 714,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect;
      const stop = installKeyboard({
        motion: { rise: { duration: 0, curve: [0, 0, 1, 1] }, fall: { duration: 0, curve: [0, 0, 1, 1] } },
      });
      try {
        const { navigator } = await mount(mode, "/agents/s/1");
        const view = $(mode === "stack" ? "[data-stack-view]" : "[data-split-view]");
        $("#composer").focus();
        viewport.height = 384;
        viewport.dispatchEvent(new Event("resize"));
        await act(() => new Promise((r) => setTimeout(r, 60)));
        const given = (): string =>
          mode === "stack" ? page("session").parentElement!.style.bottom : view.style.paddingBottom;
        expect(given()).toBe("330px");
        // Not through a variable: that would restyle the whole app on every frame.
        expect(view.style.getPropertyValue("--stack-keyboard-overlap")).toBe("");
        // A dialog over the page takes the keyboard from the field behind it, and the room is given back.
        await go(() => navigator.openOverlay("confirm"));
        await act(() => new Promise((r) => setTimeout(r, 60)));
        expect(parseFloat(given()) || 0).toBe(0);
      } finally {
        stop();
        HTMLElement.prototype.getBoundingClientRect = measure;
      }
    });
  }
});

describe("OverlayHost", () => {
  test("a field that asks for focus when the sheet opens keeps it", async () => {
    const { navigator } = await mount();
    await go(() => navigator.openOverlay("create"));
    expect(focused()).toBe("name");
  });

  test("closing gives focus back to what opened it", async () => {
    const { navigator, land } = await mount();
    $("#open").focus();
    await go(() => navigator.openOverlay("confirm"));
    expect($('[role="dialog"]').contains(document.activeElement)).toBe(true);
    await go(() => navigator.closeOverlay());
    await land();
    expect(focused()).toBe("open");
  });

  test("closing the upper of two gives focus back to the lower one", async () => {
    const { navigator, land } = await mount();
    await go(() => navigator.openOverlay("confirm"));
    $("#ok").focus();
    await go(() => navigator.openOverlay("create"));
    expect(focused()).toBe("name");
    await go(() => navigator.closeOverlay());
    await land();
    expect(focused()).toBe("ok");
  });

  for (const mode of ["stack", "split"] as const) {
    test(`the pages behind are out of reach while one is open (${mode})`, async () => {
      const { navigator, land } = await mount(mode);
      const view = $(mode === "stack" ? "[data-stack-view]" : "[data-split-view]");
      expect(view.hasAttribute("inert")).toBe(false);
      await go(() => navigator.openOverlay("confirm"));
      expect(view.hasAttribute("inert")).toBe(true);
      await go(() => navigator.closeOverlay());
      await land();
      expect(view.hasAttribute("inert")).toBe(false);
    });
  }

  test("a double tap on the backdrop closes one overlay, not two", async () => {
    const { navigator, land } = await mount();
    await go(() => navigator.openOverlay("create"));
    await go(() => navigator.openOverlay("confirm"));
    const backdrop = $('[data-stack-overlay="confirm"]');
    await go(() => {
      backdrop.click();
      backdrop.click();
    });
    await land();
    expect(navigator.getState().overlays.map((o) => o.id)).toEqual(["create"]);
  });

  test("a closed sheet slides away before it is removed", async () => {
    const { navigator, land } = await mount();
    await go(() => navigator.openOverlay("confirm"));
    await settle();
    await go(() => navigator.closeOverlay());
    await land();
    const leaving = $('[data-stack-overlay="confirm"]');
    expect(leaving.hasAttribute("inert")).toBe(true);
    await settle();
    expect(document.querySelectorAll('[data-stack-overlay="confirm"]').length).toBe(0);
  });

  test("a frame of the app's own stays until it says it has gone", async () => {
    let gone = (): void => {};
    const { navigator, land } = await mount("stack", "/agents", {
      render: ({ closing, onGone, content }) => {
        gone = onGone;
        return <div id={closing ? "closing" : "showing"}>{content}</div>;
      },
    });
    await go(() => navigator.openOverlay("confirm"));
    expect(document.querySelector("#showing")).not.toBeNull();
    await go(() => navigator.closeOverlay());
    await land();
    expect(document.querySelector("#closing")).not.toBeNull();
    await go(() => gone());
    expect(document.querySelector("#closing")).toBeNull();
  });

  test("one that covers the screen by itself gets no frame, and stays until it says it has gone", async () => {
    const { navigator, land } = await mount("stack", "/agents", { render: () => <div id="frame" /> });
    await go(() => navigator.openOverlay("picture"));
    expect(document.querySelector("#frame")).toBeNull();
    await go(() => navigator.closeOverlay());
    await land();
    const picture = $("#picture");
    expect(picture.dataset.closing).toBe("true");
    expect(picture.closest("[inert]")).not.toBeNull();
    await go(() => picture.click());
    expect(document.querySelector("#picture")).toBeNull();
  });
});

test('`<PageScroll anchor="end">` opens at its last row, and later where it was left', async () => {
  let height = 900;
  const size = Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight");
  Object.defineProperty(Element.prototype, "scrollHeight", { configurable: true, get: () => height });
  try {
    const { navigator, land } = await mount("split", "/agents/s/1");
    expect($("#rows").scrollTop).toBe(900);
    // At its end it has no position to keep: rows of another width (the phone was turned) end elsewhere.
    $("#rows").dispatchEvent(new Event("scroll"));
    await go(() => navigator.navigate("/agents/search"));
    height = 1500;
    await go(() => navigator.back());
    await land();
    expect($("#rows").scrollTop).toBe(1500);
    $("#rows").scrollTop = 300;
    $("#rows").dispatchEvent(new Event("scroll"));
    await go(() => navigator.navigate("/agents/search"));
    await go(() => navigator.back());
    await land();
    expect($("#rows").scrollTop).toBe(300);
  } finally {
    if (size) Object.defineProperty(Element.prototype, "scrollHeight", size);
  }
});

describe("a tab bar", () => {
  const tabs = async () => {
    const late = lateHistory("/agents");
    const navigator = createNavigator(routes, { history: late.history });
    const Provider = ui.StackProvider;
    const View = ui.StackView;
    await act(async () => {
      root = createRoot(box);
      root.render(
        <Provider navigator={navigator as never} mode="stack" keyboard={false}>
          <View tabBar={<nav id="tabs" />} tabBarHeight="44px" />
        </Provider>,
      );
    });
    return { navigator, land: () => act(async () => late.land()) };
  };
  const bar = () => $("[data-stack-tab-bar]");

  test("moves with the root page, stays in view while it does, and is then out of reach", async () => {
    const { navigator, land } = await tabs();
    expect(bar().hasAttribute("inert")).toBe(false);
    await go(() => navigator.to("session", { id: "1" }));
    expect(on(bar()).at(-1)?.frames).toEqual(on(page("agents")).at(-1)?.frames as Keyframe[]);
    expect(bar().style.visibility).toBe("visible");
    expect(bar().style.opacity).not.toBe("0");
    expect(Number(page("session").style.zIndex)).toBeGreaterThan(Number(bar().style.zIndex));
    expect(bar().hasAttribute("inert")).toBe(true);
    await settle();
    expect(bar().style.opacity).toBe("0");

    await go(() => navigator.up());
    await land();
    expect(on(bar()).at(-1)?.frames).toEqual(on(page("agents")).at(-1)?.frames as Keyframe[]);
    expect(bar().hasAttribute("inert")).toBe(false);
    await settle();
  });

  test("stays under the keyboard, and the root page then keeps no room for it", async () => {
    const viewport = Object.assign(new EventTarget(), {
      width: 402,
      height: 714,
      offsetTop: 0,
      offsetLeft: 0,
      scale: 1,
    });
    Object.defineProperty(window, "visualViewport", { value: viewport, configurable: true });
    Object.defineProperty(document.documentElement, "clientWidth", { value: 402, configurable: true });
    const measure = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 402, bottom: 714, width: 402, height: 714 }) as DOMRect;
    const at = { duration: 0, curve: [0, 0, 1, 1] } as const;
    const stop = installKeyboard({ motion: { rise: at, fall: at } });
    const search = document.createElement("input");
    document.body.append(search);
    const pages = () => page("agents").parentElement!.style;
    const move = async (height: number) => {
      viewport.height = height;
      viewport.dispatchEvent(new Event("resize"));
      await act(() => new Promise((r) => setTimeout(r, 60)));
    };
    try {
      await tabs();
      search.focus();
      await move(384);
      expect([pages().bottom, bar().style.bottom]).toEqual(["330px", "-330px"]);
      expect(pages().getPropertyValue("--stack-tab-bar-share")).toBe("0");
      expect(pages().getPropertyValue("--stack-bars-away")).toBe("0px"); // they end at the keyboard, not with the window
      search.blur();
      await move(714);
      expect(parseFloat(bar().style.bottom) || 0).toBe(0);
      expect(pages().getPropertyValue("--stack-tab-bar-share")).toBe("");
      expect(pages().getPropertyValue("--stack-bars-away")).toBe("");
    } finally {
      stop();
      search.remove();
      HTMLElement.prototype.getBoundingClientRect = measure;
    }
  });

  test("only the root page makes room for it", async () => {
    const { navigator } = await tabs();
    await go(() => navigator.to("session", { id: "1" }));
    expect(page("agents").style.getPropertyValue("--stack-inset-bottom")).toContain("44px");
    expect(page("session").style.getPropertyValue("--stack-inset-bottom")).not.toContain("44px");
    expect(bar().style.getPropertyValue("--stack-inset-bottom")).not.toContain("44px");
  });
});

describe("under Safari's bars", () => {
  let rect: typeof HTMLElement.prototype.getBoundingClientRect;
  let userAgent: string;
  let scrollTo: typeof window.scrollTo;
  let y = 0;
  beforeEach(() => {
    y = 0;
    rect = HTMLElement.prototype.getBoundingClientRect;
    ({ userAgent } = navigator);
    ({ scrollTo } = window);
    Object.defineProperty(navigator, "userAgent", {
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Version/27.3 Mobile/15E148 Safari/604.1",
      configurable: true,
    });
    Object.defineProperty(window, "screen", { value: { width: 402, height: 874 }, configurable: true });
    Object.defineProperty(window, "scrollY", { get: () => y, configurable: true });
    window.scrollTo = ((_x: number, to: number) => void (y = to)) as typeof window.scrollTo;
    // The window is 714 high and everything fills it.
    HTMLElement.prototype.getBoundingClientRect = () =>
      ({
        top: 0,
        bottom: 714,
        left: 0,
        right: 402,
        width: 402,
        height: 714,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
  });
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    HTMLElement.prototype.getBoundingClientRect = rect;
    Object.defineProperty(navigator, "userAgent", { value: userAgent, configurable: true });
    window.scrollTo = scrollTo;
  });

  test("pages run past the window at both ends, keep clear by as much, and the window is held in between", async () => {
    await mount();
    const pages = page("agents").parentElement as HTMLElement;
    expect([pages.style.top, pages.style.bottom]).toEqual(["-72px", "-160px"]);
    expect(page("agents").style.getPropertyValue("--stack-inset-top")).toContain("72px");
    expect(page("agents").style.getPropertyValue("--stack-inset-bottom")).toContain("160px - var(--stack-bars-away");
    expect(document.documentElement.hasAttribute("data-stack-bleed")).toBe(true);
    expect(y).toBe(72);

    y = 0; // something scrolls the window
    window.dispatchEvent(new Event("scroll"));
    expect(y).toBe(72);

    await act(async () => root?.unmount());
    root = undefined;
    expect(document.documentElement.hasAttribute("data-stack-bleed")).toBe(false);
    expect(y).toBe(0);
  });

  test("a scroll that iOS puts back after the view has gone is undone", async () => {
    await mount();
    await act(async () => root?.unmount());
    root = undefined;
    y = 72; // the end of a turn of the phone
    window.dispatchEvent(new Event("scroll"));
    expect(y).toBe(0);
  });

  test("bars that come after the page has loaded are run under too", async () => {
    let height = 874;
    const inWindow = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      return { ...inWindow.call(this), height, bottom: height };
    };
    await mount();
    expect(document.documentElement.hasAttribute("data-stack-bleed")).toBe(false);
    height = 714;
    await act(async () => void window.dispatchEvent(new Event("resize")));
    expect((page("agents").parentElement as HTMLElement).style.bottom).toBe("-160px");
    expect(y).toBe(72);
  });

  test("an overlay covers the whole screen", async () => {
    const { navigator } = await mount();
    await go(() => navigator.openOverlay("confirm"));
    const screen = $("[data-stack-overlay]").parentElement as HTMLElement;
    expect(screen.style.position).toBe("absolute");
    expect(screen.style.height).toContain("232px");
    expect(screen.style.getPropertyValue("--stack-bars-away")).toBe("0px"); // it is as high as the window at any time
    expect(screen.style.getPropertyValue("--stack-inset-bottom")).toContain("160px");
  });

  test("an overlay that measures itself as it mounts finds the screen in its place", async () => {
    const { navigator } = await mount();
    await go(() => navigator.openOverlay("picture"));
    expect(foundAt).toBe("-72px");
  });

  test("a view that is only part of the page stays inside its box", async () => {
    HTMLElement.prototype.getBoundingClientRect = () =>
      ({
        top: 100,
        bottom: 500,
        left: 0,
        right: 402,
        width: 402,
        height: 400,
        x: 0,
        y: 100,
        toJSON: () => ({}),
      }) as DOMRect;
    // The probe for the window's height is a box like any other here, so the place alone tells.
    await mount();
    const pages = page("agents").parentElement as HTMLElement;
    expect([pages.style.top, pages.style.bottom].map((v) => Math.abs(parseFloat(v)))).toEqual([0, 0]);
    expect(document.documentElement.hasAttribute("data-stack-bleed")).toBe(false);
  });
});
