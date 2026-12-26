/**
 * The DOM controller against a simulated browser: a fake `visualViewport` that the test moves the
 * way iOS and Android do, a manual clock for timers and animation frames, and layout numbers fed
 * in by hand (happy-dom has no layout). What is checked is the contract: which CSS variables and
 * attributes are written when, what is scrolled, and what gets blurred.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

import { INSET_SPACER_ATTRIBUTE } from "./glide";

// The controller reads the globals when `installKeyboard` runs, so it is imported after they exist.
let installKeyboard: typeof import("./controller").installKeyboard;
let avoidKeyboard: typeof import("./controller").avoidKeyboard;
let getKeyboardState: typeof import("./controller").getKeyboardState;
let typesOnScreen: typeof import("./controller").typesOnScreen;
let typingInFrame: typeof import("./controller").typingInFrame;
let setBleed: typeof import("./window").setBleed;

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Version/18.7 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36";

// Made after the DOM globals exist, so it is an EventTarget the controller's events can reach.
const makeViewportClass = () =>
  class FakeViewportImpl extends EventTarget {
    width = 402;
    height = 714;
    offsetTop = 0;
    offsetLeft = 0;
    scale = 1;
    /** Move it like the browser does, then tell the page. */
    set(height: number, extra: { offsetTop?: number; pinch?: number } = {}): void {
      const pinch = extra.pinch ?? 1;
      this.height = height;
      this.width = layoutWidth / pinch;
      this.offsetTop = extra.offsetTop ?? 0;
      this.scale = pageZoom * pinch;
      this.dispatchEvent(new Event("resize"));
    }
  };
type FakeViewport = InstanceType<ReturnType<typeof makeViewportClass>>;

// ---- a manual clock -----------------------------------------------------------------------------
interface Timer {
  readonly id: number;
  at: number;
  readonly run: () => void;
}
const clock = {
  now: 0,
  next: 1,
  timers: [] as Timer[],
  frames: [] as { id: number; run: (t: number) => void }[],
};
const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  raf: globalThis.requestAnimationFrame,
  caf: globalThis.cancelAnimationFrame,
  perfNow: performance.now.bind(performance),
};
function installClock(): void {
  clock.now = 0;
  clock.timers = [];
  clock.frames = [];
  const g = globalThis as Record<string, unknown>;
  g["setTimeout"] = (run: () => void, ms = 0) => {
    const id = clock.next++;
    clock.timers.push({ id, at: clock.now + ms, run });
    return id;
  };
  g["clearTimeout"] = (id: number) => {
    clock.timers = clock.timers.filter((t) => t.id !== id);
  };
  g["requestAnimationFrame"] = (run: (t: number) => void) => {
    const id = clock.next++;
    clock.frames.push({ id, run });
    return id;
  };
  g["cancelAnimationFrame"] = (id: number) => {
    clock.frames = clock.frames.filter((f) => f.id !== id);
  };
  performance.now = () => clock.now;
}
function restoreClock(): void {
  const g = globalThis as Record<string, unknown>;
  g["setTimeout"] = real.setTimeout;
  g["clearTimeout"] = real.clearTimeout;
  g["requestAnimationFrame"] = real.raf;
  g["cancelAnimationFrame"] = real.caf;
  performance.now = real.perfNow;
}
/** Run timers and animation frames for `ms`, a 16 ms frame at a time. */
function advance(ms: number): void {
  const end = clock.now + ms;
  do {
    const step = Math.min(16, end - clock.now);
    clock.now += step;
    for (const t of clock.timers.filter((t) => t.at <= clock.now).sort((a, b) => a.at - b.at)) {
      clock.timers = clock.timers.filter((x) => x !== t);
      t.run();
    }
    const frames = clock.frames;
    clock.frames = [];
    for (const f of frames) f.run(clock.now);
  } while (clock.now < end);
}

// ---- the page -----------------------------------------------------------------------------------
let viewport: FakeViewport;
let ViewportClass: ReturnType<typeof makeViewportClass>;
/** Its width, and the page zoom of the browser's menu, which makes it wider or narrower. */
let layoutWidth = 402;
let pageZoom = 1;
let layout = 714; // what `100dvh` measures: the layout viewport, which the keyboard does not shrink on iOS
let scrolled: [number, number][] = [];
const rects = new WeakMap<Element, { top: number; bottom: number }>();
const root = (): HTMLElement => document.documentElement;
const cssVar = (name: string): string => root().style.getPropertyValue(name);

function defineNavigator(userAgent: string): void {
  Object.defineProperty(navigator, "userAgent", { value: userAgent, configurable: true });
  Object.defineProperty(navigator, "platform", {
    value: userAgent.includes("Android") ? "Linux armv8l" : "iPhone",
    configurable: true,
  });
  Object.defineProperty(navigator, "maxTouchPoints", { value: 5, configurable: true });
}

function input(id = "a", parent: HTMLElement = document.body): HTMLInputElement {
  const el = document.createElement("input");
  el.id = id;
  el.type = "text";
  parent.append(el);
  return el;
}

/** A scroll area the test can describe: the numbers happy-dom cannot lay out. */
function scroller(
  parent: HTMLElement,
  box: { top: number; bottom: number; scrollTop?: number; clientHeight: number; scrollHeight: number },
): HTMLElement & { scrolledBy: number[] } {
  const el = document.createElement("div") as unknown as HTMLElement & { scrolledBy: number[] };
  el.style.overflowY = "auto";
  el.scrolledBy = [];
  let top = box.scrollTop ?? 0;
  Object.defineProperties(el, {
    scrollTop: { get: () => top, set: (v: number) => void (top = v), configurable: true },
    clientHeight: { value: box.clientHeight, configurable: true },
    scrollHeight: { value: box.scrollHeight, configurable: true },
  });
  el.scrollBy = ((opts: ScrollToOptions) => {
    el.scrolledBy.push(opts.top ?? 0);
  }) as typeof el.scrollBy;
  rects.set(el, { top: box.top, bottom: box.bottom });
  parent.append(el);
  return el;
}

const setAnimate = (value: unknown): void =>
  void Object.defineProperty(HTMLElement.prototype, "animate", { value, configurable: true, writable: true });

beforeAll(async () => {
  GlobalRegistrator.register({
    url: "https://app.test/",
    width: 402,
    height: 714,
    settings: { enableIframePageLoading: true }, // else each frame is reported as one that failed
  });
  Object.defineProperty(document.documentElement, "clientWidth", { get: () => layoutWidth, configurable: true });
  ViewportClass = makeViewportClass();
  const mod = await import("./controller");
  installKeyboard = mod.installKeyboard;
  avoidKeyboard = mod.avoidKeyboard;
  getKeyboardState = mod.getKeyboardState;
  typesOnScreen = mod.typesOnScreen;
  typingInFrame = mod.typingInFrame;
  ({ setBleed } = await import("./window"));
  // The move by the frame, which every number here can be read from; `describe("drawn by the browser")` has the other.
  setAnimate(undefined);
  // Layout: the probe measures the layout viewport; anything else answers from `rects`.
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const known = rects.get(this);
    const isProbe = this.getAttribute("aria-hidden") === "true" && this.style.position === "fixed";
    const top = isProbe ? 0 : (known?.top ?? 0);
    const bottom = isProbe ? layout : (known?.bottom ?? 0);
    return {
      top,
      bottom,
      left: 0,
      right: 402,
      width: isProbe ? 0 : 402,
      height: bottom - top,
      x: 0,
      y: top,
      toJSON: () => ({}),
    } as DOMRect;
  };
});

afterAll(async () => {
  Reflect.deleteProperty(HTMLElement.prototype, "animate"); // the browser's own is an `Element`'s
  await GlobalRegistrator.unregister();
});

let stop: () => void = () => {};

beforeEach(() => {
  installClock();
  viewport = new ViewportClass();
  layout = 714;
  layoutWidth = 402;
  pageZoom = 1;
  scrolled = [];
  document.body.innerHTML = "";
  localStorage.clear();
  root().removeAttribute("style");
  Object.defineProperty(window, "visualViewport", { value: viewport, configurable: true });
  Object.defineProperty(window, "innerWidth", { value: 402, configurable: true });
  window.scrollTo = ((x: number, y: number) => void scrolled.push([x, y])) as typeof window.scrollTo;
  Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  Object.defineProperty(document, "scrollingElement", {
    value: { scrollHeight: 714, clientHeight: 714 },
    configurable: true,
  });
  defineNavigator(IPHONE);
});

afterEach(() => {
  stop();
  stop = () => {};
  restoreClock();
});

const raise = (height = 384, extra?: { offsetTop?: number }): void => {
  viewport.set(height, extra);
  advance(600);
};

describe("on iOS (the layout stays, the visual viewport shrinks)", () => {
  test("a focused field raises the page to the keyboard and a blur puts it back", () => {
    stop = installKeyboard();
    const el = input();
    el.focus();

    raise(384);
    expect(cssVar("--stack-keyboard")).toBe("330px");
    expect(getKeyboardState()).toEqual({ up: true, height: 330, lift: 330 });

    expect(root().dataset["stackKeyboard"]).toBe("");
    el.blur();
    viewport.set(714);
    advance(100);
    expect(root().dataset["stackKeyboard"]).toBe("leaving");
    advance(500);
    expect(cssVar("--stack-keyboard")).toBe("");
    expect(root().hasAttribute("data-stack-keyboard")).toBe(false);
    expect(getKeyboardState().up).toBe(false);
  });

  test("the bottom inset goes to zero with the keyboard and comes back", () => {
    stop = installKeyboard();
    input().focus();
    raise(384);
    expect(cssVar("--stack-safe-bottom")).toBe("0px");
  });

  test("undoes the pan iOS adds, so the lift is not applied twice", () => {
    stop = installKeyboard();
    input().focus();
    raise(384, { offsetTop: 330 });
    expect(scrolled).toContainEqual([0, 0]);
  });

  test("a field is out of the keyboard's way while it takes focus, so iOS plans no pan, and back at once", () => {
    stop = installKeyboard();
    const el = input();
    el.style.transform = "scale(1)";
    rects.set(el, { top: 640, bottom: 680 });
    let during = "";
    document.addEventListener("focusin", () => (during = el.style.transform), { once: true });
    el.focus();
    expect(during).toBe("translateY(-560px)");
    advance(0);
    expect(el.style.transform).toBe("scale(1)");
    expect(cssVar("--stack-keyboard")).toBe(""); // nothing moves until there is a keyboard
  });

  test("the field is back in place in the next frame, also when that comes before the timer", () => {
    stop = installKeyboard();
    const el = input();
    rects.set(el, { top: 640, bottom: 680 });
    let drawn: string | undefined;
    document.addEventListener("focusin", () => requestAnimationFrame(() => (drawn = el.style.transform)), {
      once: true,
    });
    el.focus();
    expect(el.style.transform).toBe("translateY(-560px)");
    const frames = clock.frames;
    clock.frames = [];
    for (const frame of frames) frame.run(clock.now);
    expect(drawn).toBe("");
  });

  test("a keyboard that is told of while the field is held is followed from the field's own place", () => {
    stop = installKeyboard();
    const el = input();
    rects.set(el, { top: 640, bottom: 680 });
    el.focus();
    expect(el.style.transform).toBe("translateY(-560px)");
    viewport.set(384);
    expect(el.style.transform).toBe("");
  });

  test("with the page under Safari's bars the field is shown in the middle of what the keyboard leaves", () => {
    // The window can scroll up there, and iOS would, to bring a field near the top to the middle.
    setBleed({ top: 72, bottom: 160 });
    stop = installKeyboard();
    const [first, second] = [input("first"), input("second")];
    rects.set(first, { top: 640, bottom: 680 });
    rects.set(second, { top: 60, bottom: 100 });
    const heldAt = (el: HTMLElement, top: number): number => {
      let by = 0;
      document.addEventListener("focusin", () => (by = parseFloat(el.style.transform.replace("translateY(", ""))), {
        once: true,
      });
      el.focus();
      return top + by;
    };
    expect(Math.abs(heldAt(first, 640) - (384 - 40) / 2)).toBeLessThan(5); // the keyboard's size is a guess
    raise(384);
    expect(heldAt(second, 60)).toBe((384 - 40) / 2); // now it is known; this one is moved down to it
    second.blur();
    viewport.set(714);
    advance(600);
    stop();
    stop = installKeyboard(); // the page is opened again
    expect(heldAt(first, 640)).toBe((384 - 40) / 2);
    setBleed({ top: 0, bottom: 0 });
  });

  test("the arrows over the keyboard: held until iOS has looked, with a copy in its place that no form sends", () => {
    stop = installKeyboard();
    const form = document.createElement("form");
    document.body.append(form);
    const [first, second] = [input("first", form), input("second", form)];
    second.name = "second";
    second.value = "words";
    second.style.opacity = "0.9";
    rects.set(second, { top: 640, bottom: 680 });
    first.focus();
    raise(384);
    const copies = (): HTMLInputElement[] => [...form.querySelectorAll<HTMLInputElement>("[inert]")];

    second.focus(); // nothing was pressed: it is the arrows
    advance(130);
    expect(second.style.transform).toStartWith("translateY(");
    expect(copies().map(({ id, name, value }) => [id, name, value])).toEqual([["", "", "words"]]);
    expect(copies()[0]!.getAttribute("form")).toBe("");
    advance(100);
    expect([second.style.transform, second.style.opacity, copies().length]).toEqual(["", "0.9", 0]);

    // What is typed, and a keyboard that goes, find the field in its place.
    first.focus();
    second.focus();
    second.dispatchEvent(new Event("input", { bubbles: true }));
    expect([second.style.transform, copies().length]).toEqual(["", 0]);
    first.focus();
    second.focus();
    second.blur();
    advance(20);
    expect([second.style.transform, copies().length]).toEqual(["", 0]);

    document.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    second.focus(); // a finger: iOS looks at once
    expect(copies().length).toBe(0);
    advance(16);
    expect(second.style.transform).toBe("");

    // How many copies there are for a focus this long after a key.
    const after = (key: string, ms: number): number => {
      first.focus();
      advance(400);
      first.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      advance(ms);
      second.focus();
      return copies().length;
    };
    expect(after("a", 150)).toBe(1); // an arrow right after the last letter
    expect(after("a", 0)).toBe(0); // the page itself, which goes on to the next field
    expect(after("Enter", 150)).toBe(0);
  });

  test("a field that is already near the top, or in a page that scrolls the window, is left alone", () => {
    stop = installKeyboard();
    const high = input("high");
    rects.set(high, { top: 60, bottom: 100 });
    high.focus();
    expect(high.style.transform).toBe("");
    stop();
    stop = installKeyboard({ scroll: "document" });
    const low = input("low");
    rects.set(low, { top: 640, bottom: 680 });
    low.focus();
    expect(low.style.transform).toBe("");
  });

  test("two fields focused in the same breath are both put back", () => {
    stop = installKeyboard();
    const [a, b] = [input("a"), input("b")];
    rects.set(a, { top: 600, bottom: 640 });
    rects.set(b, { top: 650, bottom: 690 });
    a.focus();
    b.focus();
    advance(0);
    expect([a.style.transform, b.style.transform]).toEqual(["", ""]);
  });

  test("with a hardware keyboard, where none comes up, nothing moves at all", () => {
    stop = installKeyboard();
    input().focus();
    for (let i = 0; i < 20; i++) {
      advance(100);
      expect(cssVar("--stack-keyboard")).toBe("");
    }
  });

  test("a keyboard put away by its own key lowers the page; tapping the field again is a new focus", () => {
    stop = installKeyboard();
    const el = input();
    el.focus();
    raise(384);
    expect(getKeyboardState().up).toBe(true);
    viewport.set(714); // the iPad's hide-keyboard key, or a keyboard pinched to float
    advance(600);
    expect(document.activeElement === el).toBe(true); // with the floating one the person is still typing
    expect(getKeyboardState().up).toBe(false);
    expect(cssVar("--stack-keyboard")).toBe("");
    let focused = 0;
    el.addEventListener("focus", () => focused++);
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }));
    el.focus(); // what the tap goes on to do
    expect(focused).toBe(1);
    raise(384);
    expect(getKeyboardState().up).toBe(true);
    expect(cssVar("--stack-keyboard")).toBe("330px");
  });

  test("a field focused by code, for which iOS raises no keyboard, gets the focus anew with the first tap", () => {
    stop = installKeyboard();
    const el = input();
    const tapped = (): number => {
      let focused = 0;
      const count = (): void => void focused++;
      el.addEventListener("focus", count);
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }));
      el.focus();
      el.removeEventListener("focus", count);
      return focused;
    };
    advance(2000);
    el.focus();
    expect(tapped()).toBe(1);
    // Focused by that tap, or by a key: with a hardware keyboard the next one only moves the caret.
    expect(tapped()).toBe(0);
    el.blur();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    el.focus();
    expect(tapped()).toBe(0);
  });

  test("a page with little left above the keyboard is told so, for as long as it is", () => {
    stop = installKeyboard();
    const el = input();
    const said = (): boolean => root().hasAttribute("data-stack-tight");
    el.focus();
    raise(384);
    expect(said()).toBe(false);
    raise(50);
    expect(said()).toBe(true);
    raise(384);
    expect(said()).toBe(false);
    raise(50);
    el.blur();
    viewport.set(714);
    advance(600);
    expect(said()).toBe(false);
  });

  test("a textarea that is lower with the keyboard shows the line of its caret, and is scrolled no further", () => {
    stop = installKeyboard();
    const el = document.createElement("textarea");
    el.value = "one\ntwo\nthree\nfour";
    document.body.append(el);
    const real = HTMLElement.prototype.getBoundingClientRect;
    // Lines of 24px: where the last letter of the copy stands says which one the caret is on.
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this.localName !== "span") return real.call(this);
      return { top: 24 * (this.parentElement!.textContent!.split("\n").length - 1), height: 24, left: 0 } as DOMRect;
    };
    Object.defineProperties(el, {
      scrollHeight: { value: 96 },
      clientHeight: { get: () => (root().hasAttribute("data-stack-tight") ? 24 : 96) },
    });
    const shows = (at: number): number => {
      el.scrollTop = 0;
      el.focus();
      el.setSelectionRange(at, at);
      raise(50);
      const top = el.scrollTop;
      el.blur();
      viewport.set(714);
      advance(600);
      return top;
    };
    expect([shows(2), shows(9), shows(el.value.length)]).toEqual([0, 48, 72]);
    HTMLElement.prototype.getBoundingClientRect = real;
  });

  test("moving to another field keeps the keyboard up", () => {
    stop = installKeyboard();
    const a = input("a");
    const b = input("b");
    a.focus();
    raise(384);
    b.focus();
    advance(300);
    expect(getKeyboardState().up).toBe(true);
    expect(cssVar("--stack-keyboard")).toBe("330px");
  });

  test("a field in a frame: room once the keyboard is there, none as soon as the frame says that it lost the focus", () => {
    stop = installKeyboard();
    const frame = document.createElement("iframe");
    document.body.append(frame);
    frame.focus();
    raise(384);
    expect(cssVar("--stack-keyboard")).toBe("330px");

    // The frame still has the focus, and the keyboard is still where it was.
    typingInFrame(frame, false);
    advance(600);
    expect(cssVar("--stack-keyboard")).toBe("");
    raise(500);
    expect(cssVar("--stack-keyboard")).toBe("");

    typingInFrame(frame, true);
    raise(384);
    expect(cssVar("--stack-keyboard")).toBe("330px");
  });

  test("a change of keyboard size while it is up is followed", () => {
    stop = installKeyboard();
    input().focus();
    raise(384);
    raise(330); // a taller keyboard (number pad → full)
    expect(cssVar("--stack-keyboard")).toBe("384px");
  });

  test("a pinch zoom is not a keyboard", () => {
    stop = installKeyboard();
    input().focus();
    viewport.set(300, { offsetTop: 0, pinch: 2 });
    advance(600);
    expect(getKeyboardState().up).toBe(false);
  });

  test("a page made smaller in Safari's menu has a keyboard too, and fields that iOS does not zoom in on", () => {
    // Measured on the iOS 27 simulator at 75%: `scale` is 0.75 without a finger on it.
    [pageZoom, layoutWidth, layout] = [0.75, 536, 952];
    viewport.set(952);
    stop = installKeyboard();
    advance(16);
    expect(cssVar("--stack-page-zoom")).toBe("0.750");
    input().focus();
    raise(512);
    expect(cssVar("--stack-keyboard")).toBe("440px");
    [pageZoom, layoutWidth, layout] = [1.25, 322, 571];
    raise(307);
    expect(cssVar("--stack-keyboard")).toBe("264px");
    expect(cssVar("--stack-page-zoom")).toBe("");
  });

  test("a small change (a toolbar) is not a keyboard", () => {
    stop = installKeyboard();
    input().focus();
    raise(692);
    expect(getKeyboardState().up).toBe(false);
  });

  test("a focused checkbox or button raises nothing", () => {
    stop = installKeyboard();
    const box = document.createElement("input");
    box.type = "checkbox";
    document.body.append(box);
    box.focus();
    advance(200);
    expect(cssVar("--stack-keyboard")).toBe("");
    const readonly = input("ro");
    readonly.readOnly = true;
    readonly.focus();
    advance(200);
    expect(cssVar("--stack-keyboard")).toBe("");
  });
});

test("typing on the screen is told from a hardware keyboard, whose bar takes a little of the bottom too", () => {
  stop = installKeyboard();
  input().focus();
  expect(typesOnScreen()).toBe(false);
  raise(714 - 57);
  expect([getKeyboardState().up, typesOnScreen()]).toEqual([true, false]);
  expect(root().dataset["stackKeyboard"]).toBe("bar");
  raise(384);
  expect(typesOnScreen()).toBe(true);
  expect(root().dataset["stackKeyboard"]).toBe("");
  (document.activeElement as HTMLElement).blur();
  viewport.set(714);
  advance(600);
  expect(typesOnScreen()).toBe(false);
});

describe("scrolling", () => {
  test("a page that scrolls the window keeps the browser's own pan and is not shrunk", () => {
    Object.defineProperty(document, "scrollingElement", {
      value: { scrollHeight: 3000, clientHeight: 714 },
      configurable: true,
    });
    stop = installKeyboard();
    input().focus();
    raise(384, { offsetTop: 330 });
    expect(getKeyboardState()).toEqual({ up: true, height: 330, lift: 330 });
    expect(cssVar("--stack-keyboard")).toBe(""); // not shrunk
    expect(scrolled).toEqual([]); // the pan is left alone
  });

  test("a page as high as the window does not scroll it, also where the document says the window is lower", () => {
    layout = 874;
    Object.defineProperty(document, "scrollingElement", {
      value: { scrollHeight: 874, clientHeight: 812 },
      configurable: true,
    });
    viewport.set(874);
    stop = installKeyboard();
    input().focus();
    raise(478);
    expect(cssVar("--stack-keyboard")).toBe("396px");
  });

  test("`scroll: contained` wins over what the document looks like", () => {
    Object.defineProperty(document, "scrollingElement", {
      value: { scrollHeight: 3000, clientHeight: 714 },
      configurable: true,
    });
    stop = installKeyboard({ scroll: "contained" });
    input().focus();
    raise(384);
    expect(cssVar("--stack-keyboard")).toBe("330px");
  });

  test("a scroll area resting at its end stays at its end as the page shrinks", () => {
    stop = installKeyboard();
    const list = scroller(document.body, {
      top: 0,
      bottom: 600,
      scrollTop: 1000,
      clientHeight: 600,
      scrollHeight: 1600,
    });
    list.setAttribute("data-stack-scroll", "");
    const middle = scroller(document.body, {
      top: 0,
      bottom: 600,
      scrollTop: 100,
      clientHeight: 600,
      scrollHeight: 1600,
    });
    middle.setAttribute("data-stack-scroll", "");
    input().focus();
    raise(384);
    expect(list.scrollTop).toBe(1600);
    expect(middle.scrollTop).toBe(100);
  });

  test("an area needs no mark: one that has scrolled to its end is known", () => {
    stop = installKeyboard();
    const list = scroller(document.body, {
      top: 0,
      bottom: 600,
      scrollTop: 1000,
      clientHeight: 600,
      scrollHeight: 1600,
    });
    const untouched = scroller(document.body, {
      top: 0,
      bottom: 600,
      scrollTop: 1000,
      clientHeight: 600,
      scrollHeight: 1600,
    });
    list.dispatchEvent(new Event("scroll"));
    input().focus();
    raise(384);
    expect(list.scrollTop).toBe(1600);
    expect(untouched.scrollTop).toBe(1000);
  });

  test("a form at its end does not carry the field being typed in out of view", () => {
    stop = installKeyboard();
    const box = { top: 0, bottom: 714, scrollTop: 300, clientHeight: 714, scrollHeight: 1014 };
    const form = scroller(document.body, box);
    form.setAttribute("data-stack-scroll", "");
    const el = input("high", form);
    rects.set(el, { top: 180, bottom: 220 });
    el.focus();
    raise(384);
    expect(form.scrollTop).toBe(300);
    expect(form.scrolledBy).toEqual([]);
    Object.defineProperty(form, "clientHeight", { value: 384, configurable: true });
    el.blur();
    viewport.set(714);
    advance(600);
    expect(form.scrollTop).toBe(300); // where it was, so nothing moves on the way down either
  });

  test("the last field of a form goes up with the keyboard, not in one jump once it is up", () => {
    stop = installKeyboard();
    const box = { top: 0, bottom: 714, scrollTop: 300, clientHeight: 714, scrollHeight: 1014 };
    const form = scroller(document.body, box);
    form.setAttribute("data-stack-scroll", "");
    const el = input("low", form);
    rects.set(el, { top: 640, bottom: 680 });
    form.scrollBy = ((o: ScrollToOptions) => {
      const by = o.top ?? 0;
      form.scrolledBy.push(by);
      const at = rects.get(el) ?? { top: 0, bottom: 0 };
      rects.set(el, { top: at.top - by, bottom: at.bottom - by });
    }) as typeof form.scrollBy;
    el.focus();
    raise(384);
    expect(rects.get(el)?.bottom).toBeCloseTo(384 - 16, 0);
    expect(form.scrolledBy.length).toBeGreaterThan(5);
    expect(Math.max(...form.scrolledBy)).toBeLessThan(120);
  });

  test("`stickToEnd: false` leaves scroll areas alone", () => {
    stop = installKeyboard({ stickToEnd: false });
    const list = scroller(document.body, {
      top: 0,
      bottom: 600,
      scrollTop: 1000,
      clientHeight: 600,
      scrollHeight: 1600,
    });
    list.setAttribute("data-stack-scroll", "");
    input().focus();
    raise(384);
    expect(list.scrollTop).toBe(1000);
  });

  test("a field under the keyboard is scrolled into view, through every scroll area around it", () => {
    stop = installKeyboard();
    const outer = scroller(document.body, { top: 0, bottom: 700, clientHeight: 700, scrollHeight: 2000 });
    const inner = scroller(outer, { top: 100, bottom: 700, clientHeight: 600, scrollHeight: 1500 });
    const el = input("low", inner);
    rects.set(el, { top: 600, bottom: 640 });
    el.focus();
    raise(384);
    expect(inner.scrolledBy.length).toBeGreaterThan(0);
    expect(inner.scrolledBy[0]).toBeGreaterThan(0);
  });

  test("`reveal: false` does not scroll", () => {
    stop = installKeyboard({ reveal: false });
    const area = scroller(document.body, { top: 0, bottom: 700, clientHeight: 700, scrollHeight: 2000 });
    const el = input("low", area);
    rects.set(el, { top: 600, bottom: 640 });
    el.focus();
    raise(384);
    expect(area.scrolledBy).toEqual([]);
  });

  test("a bar that lies over the end of an area, which says so by its scroll padding, does not cover the field", () => {
    const area = scroller(document.body, { top: 0, bottom: 714, clientHeight: 714, scrollHeight: 2000 });
    area.style.scrollPaddingBottom = "100px";
    const el = input("a", area);
    rects.set(el, { top: 300, bottom: 340 }); // the keyboard leaves 384, the bar 284
    stop = installKeyboard();
    el.focus();
    raise(384);
    expect(area.scrolledBy.reduce((sum, by) => sum + by, 0)).toBeGreaterThanOrEqual(340 + 16 - 284);
  });

  test("an area marked `data-stack-stay` is not scrolled to the field in it, as the keyboard comes or on a new focus", () => {
    stop = installKeyboard();
    const area = scroller(document.body, { top: 0, bottom: 700, clientHeight: 700, scrollHeight: 2000 });
    area.setAttribute("data-stack-stay", "");
    const el = input("low", area);
    rects.set(el, { top: 1900, bottom: 1920 });
    el.focus();
    raise(384);
    el.blur();
    el.focus();
    advance(600);
    expect(area.scrolledBy).toEqual([]);
    area.removeAttribute("data-stack-stay");
    el.blur();
    el.focus();
    advance(600);
    expect(area.scrolledBy.length).toBeGreaterThan(0);
  });

  test("a chat that fitted the screen shows its last row once the keyboard leaves less of it", () => {
    stop = installKeyboard();
    const make = (value: string) => {
      const el = scroller(document.body, { top: 0, bottom: 600, clientHeight: 600, scrollHeight: 600 });
      el.setAttribute("data-stack-scroll", value);
      return el;
    };
    const [chat, form] = [make("end"), make("")];
    input().focus();
    viewport.set(384);
    for (const el of [chat, form]) Object.defineProperty(el, "clientHeight", { value: 270, configurable: true });
    advance(600);
    expect(chat.scrollTop).toBe(600);
    expect(form.scrollTop).toBe(0);
  });
});

describe("avoidKeyboard", () => {
  const overlap = (el: HTMLElement): string => el.style.getPropertyValue("--stack-keyboard-overlap");
  const boxTo = (bottom: number, parent: HTMLElement = document.body): HTMLElement => {
    const el = document.createElement("div");
    rects.set(el, { top: 0, bottom });
    parent.append(el);
    return el;
  };

  test("a box gives up only the part of it that is covered", () => {
    const full = boxTo(714);
    const short = boxTo(500); // ends 214 above the bottom: covered by 116 of the 330
    const clear = boxTo(300);
    const stops = [full, short, clear].map((el) => avoidKeyboard(el));
    stop = installKeyboard();
    input().focus();
    raise(384);
    expect([full, short, clear].map(overlap)).toEqual(["330px", "116px", "0px"]);
    for (const s of stops) s();
    expect(overlap(full)).toBe("");
  });

  test("a page iOS has panned for the moment keeps all of its room", () => {
    const el = boxTo(714);
    const off = avoidKeyboard(el);
    stop = installKeyboard();
    input().focus();
    advance(5);
    // Mid-rise iOS scrolls the window by 215: everything measures that much higher.
    Object.defineProperty(window, "scrollY", { value: 215, configurable: true });
    rects.set(el, { top: -215, bottom: 714 - 215 });
    raise(384, { offsetTop: 0 });
    expect(overlap(el)).toBe("330px");
    off();
  });

  test("an app that shrinks its root itself is not made to shrink twice", () => {
    const el = boxTo(714);
    // The root has `height: calc(100dvh - var(--stack-keyboard))`, so the box ends higher already.
    el.getBoundingClientRect = () => ({ bottom: layout - (parseFloat(cssVar("--stack-keyboard")) || 0) }) as DOMRect;
    const off = avoidKeyboard(el);
    stop = installKeyboard();
    input().focus();
    raise(384);
    expect(cssVar("--stack-keyboard")).toBe("330px");
    expect(overlap(el)).toBe("0px");
    off();
  });

  test("a box inside another is measured after the outer one has made room, whichever came first", () => {
    const outer = boxTo(714);
    const inner = boxTo(714, outer);
    inner.getBoundingClientRect = () => ({ bottom: 714 - (parseFloat(overlap(outer)) || 0) }) as DOMRect;
    const offs = [avoidKeyboard(inner), avoidKeyboard(outer)];
    stop = installKeyboard();
    input().focus();
    raise(384);
    expect([overlap(outer), overlap(inner)]).toEqual(["330px", "0px"]);
    for (const off of offs) off();
  });

  test("with a function, that gets the number and no variable is written", () => {
    const el = boxTo(714);
    const given: number[] = [];
    const off = avoidKeyboard(el, (px) => given.push(px));
    stop = installKeyboard();
    input().focus();
    raise(384);
    expect(given.at(-1)).toBe(330);
    expect(el.style.getPropertyValue("--stack-keyboard")).toBe("330px");
    expect(given).toEqual([...new Set(given)]); // only when it changes
    expect(overlap(el)).toBe("");
    off();
    expect(given.at(-1)).toBe(0);
  });

  test("inside such an element `--stack-keyboard` takes one step, so its content is not restyled by the frame", () => {
    const el = boxTo(714);
    const off = avoidKeyboard(el, () => {});
    stop = installKeyboard();
    const field = input();
    field.focus();
    viewport.set(384);
    const inside = new Set<string>();
    const outside = new Set<string>();
    for (let t = 0; t < 600; t += 16) {
      advance(16);
      inside.add(el.style.getPropertyValue("--stack-keyboard"));
      outside.add(cssVar("--stack-keyboard"));
    }
    expect([...inside].filter(Boolean)).toEqual(["330px"]);
    expect(outside.size).toBeGreaterThan(10);
    field.blur();
    viewport.set(714);
    advance(600);
    expect(el.style.getPropertyValue("--stack-keyboard")).toBe("");
    off();
  });

  test("a page behind a sheet stays as it is while the keyboard is up for the sheet, and as it goes", () => {
    const page = boxTo(714);
    const given: number[] = [];
    const off = avoidKeyboard(page, (px) => given.push(px));
    page.toggleAttribute("inert", true);
    stop = installKeyboard();
    const inSheet = input();
    inSheet.focus();
    raise(384);
    page.toggleAttribute("inert", false); // the sheet closes, taking its field along
    inSheet.remove();
    viewport.set(714);
    advance(32);
    expect(page.hasAttribute("data-stack-behind")).toBe(true); // for as long as the keyboard is there
    advance(600);
    expect(page.hasAttribute("data-stack-behind")).toBe(false);
    expect(given).toEqual([]);

    // The next time the keyboard is for the page itself.
    input("own", page).focus();
    raise(384);
    expect(given.at(-1)).toBe(330);
    off();
  });

  for (const uses of [true, false]) {
    test(`a bar at the foot of a page only goes up, then only down, ${uses ? "standing on the inset" : "ignoring the inset"}`, () => {
      // A phone with a 34px home indicator.
      const measured = globalThis.getComputedStyle;
      const read = window.getComputedStyle.bind(window);
      globalThis.getComputedStyle = ((el: Element) =>
        (el as HTMLElement).style.position === "fixed"
          ? { paddingBottom: "34px" }
          : read(el)) as typeof getComputedStyle;
      const el = boxTo(714);
      let room = 0;
      const off = avoidKeyboard(el, (px) => (room = px));
      try {
        stop = installKeyboard();
        const insets = new Set<number>();
        const foot = (): number => {
          const inset = parseFloat(el.style.getPropertyValue("--stack-safe-bottom") || "34");
          insets.add(inset);
          return room + (uses ? inset : 0);
        };
        const follow = (): number[] => {
          const seen = [foot()];
          for (let t = 0; t < 600; t += 16) {
            advance(16);
            seen.push(foot());
          }
          return seen;
        };
        const field = input();
        field.focus();
        viewport.set(384);
        const up = follow();
        expect(up).toEqual([...up].sort((a, b) => a - b));
        expect(up.at(-1)).toBe(330);
        field.blur();
        viewport.set(714);
        const down = follow();
        expect(down).toEqual([...down].sort((a, b) => b - a));
        expect(down.at(-1)).toBe(uses ? 34 : 0);
        expect([...insets].sort((a, b) => a - b)).toEqual([0, 11.33, 22.67, 34]); // each change restyles the page
      } finally {
        off();
        globalThis.getComputedStyle = measured;
      }
    });
  }

  test("a box that appears while the keyboard is up makes room at once, and all of it goes back", () => {
    stop = installKeyboard();
    const el = input();
    el.focus();
    raise(384);
    const late = boxTo(714);
    const off = avoidKeyboard(late);
    expect(overlap(late)).toBe("330px");
    el.blur();
    viewport.set(714);
    advance(600);
    expect(overlap(late)).toBe("");
    off();
  });

  test("a page that scrolls the window makes no room", () => {
    const el = boxTo(3000);
    const off = avoidKeyboard(el);
    stop = installKeyboard({ scroll: "document" });
    input().focus();
    raise(384);
    expect(overlap(el)).toBe("");
    off();
  });
});

describe("a layout that makes no room", () => {
  // The window really moves here, as Safari's does, and what is on the page moves with it.
  const movable = (
    el: HTMLElement,
    box: { top: number; bottom: number },
    clear: () => number = () => 0,
  ): (() => number) => {
    let y = 0;
    window.scrollTo = ((_x: number, to: number) => {
      y = to;
      Object.defineProperty(window, "scrollY", { value: y, configurable: true });
      window.dispatchEvent(new Event("scroll"));
    }) as typeof window.scrollTo;
    el.getBoundingClientRect = () => ({ top: box.top - clear() - y, bottom: box.bottom - clear() - y }) as DOMRect;
    return () => y;
  };

  test("the window moves up with the keyboard until the field shows, and back down with it", () => {
    stop = installKeyboard();
    const el = input();
    const y = movable(el, { top: 640, bottom: 690 });
    el.focus();
    viewport.set(384);
    const seen: number[] = [];
    for (let t = 0; t < 600; t += 16) {
      advance(16);
      seen.push(y());
    }
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(y()).toBe(690 - 384 + 8);

    el.blur();
    viewport.set(714);
    advance(80);
    expect(y()).toBeGreaterThan(0);
    expect(y()).toBeLessThan(314);
    advance(600);
    expect(y()).toBe(0);
  });

  test("a page that does make room is never moved", () => {
    stop = installKeyboard();
    const el = input();
    const y = movable(el, { top: 640, bottom: 690 }, () => parseFloat(cssVar("--stack-keyboard")) || 0);
    el.focus();
    viewport.set(384);
    for (let t = 0; t < 600; t += 16) {
      advance(16);
      expect(y()).toBe(0);
    }
  });

  test("a field that grew and glides to its new place is measured by its `data-field`, which stands there already", () => {
    stop = installKeyboard();
    const composer = document.createElement("div");
    composer.setAttribute("data-field", "");
    document.body.append(composer);
    const room = () => parseFloat(cssVar("--stack-keyboard")) || 0;
    movable(composer, { top: 640, bottom: 690 }, room);
    const el = input("a", composer);
    movable(el, { top: 640, bottom: 690 }, room);
    el.focus();
    raise(384);
    const y = movable(el, { top: 640, bottom: 720 }, room);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    expect(y()).toBe(0);
  });

  test("a field its scroll area can bring up is left to the scroll area", () => {
    stop = installKeyboard();
    const list = scroller(document.body, { top: 0, bottom: 714, clientHeight: 714, scrollHeight: 1600 });
    const el = input("a", list);
    const y = movable(el, { top: 640, bottom: 690 });
    el.focus();
    raise(384);
    expect(y()).toBe(0);
  });

  test("not with `reveal: false`, nor when the window is the one that scrolls", () => {
    for (const options of [{ reveal: false }, { scroll: "document" }] as const) {
      const off = installKeyboard(options);
      const el = input();
      const y = movable(el, { top: 640, bottom: 690 });
      el.focus();
      raise(384);
      expect(y()).toBe(0);
      off();
      el.remove();
      viewport.set(714);
    }
  });
});

describe("keeping up with the keyboard", () => {
  test("the rise starts as far along as the keyboard is when the first frame is drawn", () => {
    stop = installKeyboard({ motion: { rise: { duration: 100, curve: [0, 0, 1, 1], lead: 30 } } });
    input().focus();
    advance(16);
    viewport.set(384);
    advance(16);
    expect(parseFloat(cssVar("--stack-keyboard"))).toBeGreaterThan(330 * 0.3);
  });

  test("the iPad's hide-keyboard key is followed at once", () => {
    stop = installKeyboard();
    input().focus();
    raise(384);
    viewport.set(714);
    expect(getKeyboardState().up).toBe(false);
    advance(48);
    expect(parseFloat(cssVar("--stack-keyboard"))).toBeLessThan(330);
  });

  test("a pinch while the keyboard is up is not the keyboard leaving", () => {
    stop = installKeyboard();
    input().focus();
    raise(384);
    viewport.set(192, { pinch: 2 });
    advance(600);
    expect(getKeyboardState()).toEqual({ up: true, height: 330, lift: 330 });
    expect(cssVar("--stack-keyboard")).toBe("330px");
  });
});

describe("putting the keyboard away", () => {
  const touch = (type: string, x: number, y: number, target: Element): void => {
    const e = new Event(type, { bubbles: true });
    Object.defineProperties(e, {
      touches: { value: type === "touchend" ? [] : [{ clientX: x, clientY: y }] },
      pointerType: { value: "touch" },
      pointerId: { value: 1 },
      clientX: { value: x },
      clientY: { value: y },
    });
    target.dispatchEvent(e);
  };

  /** Whether the field has the focus still, once one it is to lose is gone. */
  const keepsFocus = (el: Element): boolean => {
    advance(40);
    return document.activeElement === el;
  };

  test("a tap on empty page blurs the field; a tap on a button or another field does not", () => {
    stop = installKeyboard();
    const el = input();
    const button = document.createElement("button");
    const blank = document.createElement("div");
    document.body.append(button, blank);
    el.focus();
    raise(384);
    touch("pointerdown", 10, 10, button);
    touch("pointerup", 10, 10, button);
    expect(keepsFocus(el)).toBe(true);
    touch("pointerdown", 10, 10, blank);
    touch("pointerup", 11, 11, blank);
    expect(keepsFocus(el)).toBe(false);
  });

  test("a tap that moved is a scroll, not a dismissal", () => {
    stop = installKeyboard();
    const el = input();
    const blank = document.createElement("div");
    document.body.append(blank);
    el.focus();
    raise(384);
    touch("pointerdown", 10, 10, blank);
    touch("pointerup", 10, 80, blank);
    expect(keepsFocus(el)).toBe(true);
  });

  test("`dismissOnTap: false` keeps the keyboard", () => {
    stop = installKeyboard({ dismissOnTap: false });
    const el = input();
    const blank = document.createElement("div");
    document.body.append(blank);
    el.focus();
    raise(384);
    touch("pointerdown", 10, 10, blank);
    touch("pointerup", 10, 10, blank);
    expect(keepsFocus(el)).toBe(true);
  });

  test("a drag down on the page lowers it; a drag sideways does not", () => {
    stop = installKeyboard();
    const el = input();
    const blank = document.createElement("div");
    document.body.append(blank);
    el.focus();
    raise(384);
    touch("touchstart", 100, 100, blank);
    touch("touchmove", 160, 104, blank);
    expect(keepsFocus(el)).toBe(true);
    touch("touchstart", 100, 100, blank);
    touch("touchmove", 104, 160, blank);
    expect(keepsFocus(el)).toBe(false);
  });

  test("a drag down that takes a sheet along leaves the keyboard to it, one that scrolls in the sheet lowers it", () => {
    stop = installKeyboard();
    const el = input();
    const [sheet, list] = [document.createElement("div"), document.createElement("div")];
    sheet.setAttribute("data-stack-sheet", "");
    sheet.append(list);
    document.body.append(sheet);
    el.focus();
    raise(384);
    touch("touchstart", 100, 100, list);
    touch("touchmove", 104, 160, list);
    expect(keepsFocus(el)).toBe(true);
    list.scrollTop = 40;
    touch("touchstart", 100, 100, list);
    touch("touchmove", 104, 160, list);
    expect(keepsFocus(el)).toBe(false);
  });

  test("the page sets off before the field loses the focus, and another field that takes it meanwhile keeps it", () => {
    stop = installKeyboard();
    const [el, other] = [input(), input()];
    const blank = document.createElement("div");
    document.body.append(blank);
    const drag = (): void => {
      touch("touchstart", 100, 100, blank);
      touch("touchmove", 104, 160, blank);
    };
    el.focus();
    raise(384);
    drag();
    expect(getKeyboardState().up).toBe(false);
    expect(document.activeElement === el).toBe(true);
    expect(keepsFocus(el)).toBe(false);
    viewport.set(714);
    advance(600);
    expect(cssVar("--stack-keyboard")).toBe("");
    el.focus();
    raise(384);
    drag();
    other.focus();
    expect(keepsFocus(other)).toBe(true);
    advance(600);
    expect(cssVar("--stack-keyboard")).toBe("330px");
  });

  test("the list whose drag lowers the keyboard follows the finger, not its end", () => {
    stop = installKeyboard();
    const list = scroller(document.body, {
      top: 0,
      bottom: 600,
      scrollTop: 1000,
      clientHeight: 600,
      scrollHeight: 1600,
    });
    const other = scroller(document.body, {
      top: 0,
      bottom: 600,
      scrollTop: 1000,
      clientHeight: 600,
      scrollHeight: 1600,
    });
    for (const el of [list, other]) el.setAttribute("data-stack-scroll", "");
    const row = document.createElement("p");
    list.append(row);
    input().focus();
    raise(384);
    for (const el of [list, other]) el.scrollTop = 1000;
    touch("touchstart", 100, 100, row);
    touch("touchmove", 104, 160, row);
    list.scrollTop = 940; // what the browser does with the drag
    viewport.set(714);
    advance(600);
    expect(list.scrollTop).toBe(940);
    expect(other.scrollTop).toBe(1600);
  });

  /** A chat's field with words in it, the caret at `at` (or that much selected), and the keyboard up. */
  const typed = (value: string, from: number, to = from): HTMLTextAreaElement => {
    stop = installKeyboard();
    const el = document.createElement("textarea");
    document.body.append(el);
    rects.set(el, { top: 330, bottom: 370 });
    el.focus();
    el.value = value;
    el.setSelectionRange(from, to);
    raise(384);
    return el;
  };

  test("a drag down that starts on the field, or on a button beside it, lowers it as well", () => {
    const el = typed("some words", 10);
    touch("touchstart", 100, 350, el);
    touch("touchmove", 100, 330, el);
    expect(keepsFocus(el)).toBe(true);
    touch("touchmove", 102, 380, el);
    expect(keepsFocus(el)).toBe(false);
    const button = document.createElement("button");
    document.body.append(button);
    el.focus();
    raise(384);
    touch("touchstart", 300, 350, button);
    touch("touchmove", 300, 380, button);
    expect(keepsFocus(el)).toBe(false);
  });

  test("a drag in the field that is after its text does not", () => {
    const down = (el: Element, x: number, wait = 0): void => {
      touch("touchstart", x, 350, el);
      advance(wait);
      touch("touchmove", x, 390, el);
      touch("touchend", x, 390, el);
    };
    // Its text is selected: a handle is dragged.
    let el = typed("some words", 0, 4);
    down(el, 200);
    expect(keepsFocus(el)).toBe(true);
    stop?.();
    // Scrolled down: the drag scrolls it back up.
    el = typed("some words", 10);
    el.scrollTop = 40;
    down(el, 200);
    expect(keepsFocus(el)).toBe(true);
    // Or what scrolls its text, as in an editor.
    el.scrollTop = 0;
    const lines = document.createElement("div");
    lines.setAttribute("data-stack-text", "");
    el.replaceWith(lines);
    lines.append(el);
    el.focus();
    lines.scrollTop = 40;
    down(el, 200);
    expect(keepsFocus(el)).toBe(true);
    lines.scrollTop = 0;
    // The finger rested on it first.
    down(el, 200, 600);
    expect(keepsFocus(el)).toBe(true);
    // It selected something on the way.
    touch("touchstart", 200, 350, el);
    document.dispatchEvent(new Event("selectionchange"));
    touch("touchmove", 200, 390, el);
    touch("touchend", 200, 390, el);
    expect(keepsFocus(el)).toBe(true);
    // It took hold of the caret, which has lines to go down to; further along the same drag lowers it.
    el.setSelectionRange(0, 0);
    down(el, 10);
    expect(keepsFocus(el)).toBe(true);
    down(el, 200);
    expect(keepsFocus(el)).toBe(false);
  });

  test("`data-stack-keep-keyboard` keeps it", () => {
    stop = installKeyboard();
    const el = input();
    const keep = document.createElement("div");
    keep.setAttribute("data-stack-keep-keyboard", "");
    document.body.append(keep);
    el.focus();
    raise(384);
    touch("pointerdown", 10, 10, keep);
    touch("pointerup", 10, 10, keep);
    expect(keepsFocus(el)).toBe(true);
    touch("touchstart", 10, 10, keep);
    touch("touchmove", 10, 60, keep);
    expect(keepsFocus(el)).toBe(true);
  });

  test("a field in a page that goes inert is blurred", async () => {
    stop = installKeyboard();
    const page = document.createElement("section");
    document.body.append(page);
    const el = input("a", page);
    el.focus();
    raise(384);
    page.setAttribute("inert", "");
    await Promise.resolve();
    await new Promise((r) => queueMicrotask(() => r(undefined)));
    advance(50);
    expect(keepsFocus(el)).toBe(false);
  });
});

describe("on Android", () => {
  const tag = (content: string): HTMLMetaElement => {
    const el = document.createElement("meta");
    el.name = "viewport";
    el.content = content;
    document.head.append(el);
    return el;
  };
  afterEach(() => document.querySelector("meta[name=viewport]")?.remove());

  test("asks the browser to shrink the page, and takes that back", () => {
    defineNavigator(ANDROID);
    const viewportTag = tag("width=device-width");
    stop = installKeyboard();
    expect(viewportTag.content).toBe("width=device-width, interactive-widget=resizes-content");
    stop();
    expect(viewportTag.content).toBe("width=device-width");
  });

  test("a page that says itself what it wants keeps it, and iOS is never asked", () => {
    defineNavigator(ANDROID);
    const viewportTag = tag("width=device-width, interactive-widget=resizes-visual");
    stop = installKeyboard();
    expect(viewportTag.content).toBe("width=device-width, interactive-widget=resizes-visual");
    stop();
    viewportTag.content = "width=device-width";
    defineNavigator(IPHONE);
    stop = installKeyboard();
    expect(viewportTag.content).toBe("width=device-width");
  });

  test("the browser has shrunk the page: the keyboard is told, and nothing is lifted", () => {
    defineNavigator(ANDROID);
    stop = installKeyboard();
    input().focus();
    layout = 400; // `100dvh` followed the keyboard down
    raise(400);
    expect(getKeyboardState()).toEqual({ up: true, height: 314, lift: 0 });
    expect(cssVar("--stack-keyboard")).toBe("");
    expect(root().hasAttribute("data-stack-keyboard")).toBe(true);
    layout = 714; // the back button: the field keeps the focus
    raise(714);
    expect(getKeyboardState().up).toBe(false);
    expect(root().hasAttribute("data-stack-keyboard")).toBe(false);
  });

  test("one that does not know how leaves it to the page", () => {
    defineNavigator(ANDROID);
    stop = installKeyboard();
    input().focus();
    advance(200);
    expect(cssVar("--stack-keyboard")).toBe("");
    raise(400);
    expect(getKeyboardState()).toEqual({ up: true, height: 314, lift: 314 });
  });
});

describe("installing", () => {
  test("a second install on the same root does nothing, and the first can be undone", () => {
    stop = installKeyboard();
    const again = installKeyboard();
    input().focus();
    raise(384);
    again();
    expect(getKeyboardState().up).toBe(true);
    stop();
    expect(cssVar("--stack-keyboard")).toBe("");
    expect(getKeyboardState().up).toBe(false);
    expect(document.querySelector("[aria-hidden]")).toBeNull();
    stop = installKeyboard();
    input("again").focus();
    raise(384);
    expect(getKeyboardState().up).toBe(true);
  });

  test("uninstalled, it no longer reacts", () => {
    stop = installKeyboard();
    stop();
    input().focus();
    raise(384);
    expect(getKeyboardState().up).toBe(false);
  });

  test("`fit` adds the rule that shrinks the page, and removes it", () => {
    stop = installKeyboard({ fit: "#app" });
    expect(document.head.textContent).toContain("#app");
    stop();
    expect(document.head.textContent).not.toContain("#app");
  });

  test("without a visual viewport it does nothing and does not throw", () => {
    Object.defineProperty(window, "visualViewport", { value: null, configurable: true });
    const off = installKeyboard();
    input().focus();
    advance(100);
    expect(getKeyboardState().up).toBe(false);
    off();
  });

  test("tells subscribers when it goes up and down, not on every frame", async () => {
    const { subscribeKeyboard } = await import("./controller");
    let calls = 0;
    const off = subscribeKeyboard(() => void calls++);
    stop = installKeyboard();
    const el = input();
    el.focus();
    raise(384);
    const up = calls;
    expect(up).toBeGreaterThan(0);
    advance(300);
    expect(calls).toBe(up);
    el.blur();
    viewport.set(714);
    advance(600);
    expect(calls).toBeGreaterThan(up);
    off();
  });
});

/** Areas that scroll, clamp and glide, a window that moves, and fields placed in what scrolls. */
describe("attacks on what shows", () => {
  let windowY = 0;
  beforeEach(() => {
    windowY = 0;
    Object.defineProperty(window, "scrollY", { get: () => windowY, configurable: true });
    window.scrollTo = ((_x: number, y: number) => void (windowY = y)) as typeof window.scrollTo;
  });
  const keyboard = (): number => parseFloat(cssVar("--stack-keyboard")) || 0;
  const box = (top: number, bottom: number): DOMRect =>
    ({ top, bottom, left: 0, width: 402, height: bottom - top }) as DOMRect;

  function area(parent: HTMLElement, edges: () => readonly [number, number], content: number, start = 0): HTMLElement {
    const el = document.createElement("div");
    el.style.overflowY = "auto";
    const height = (): number => edges()[1] - edges()[0];
    const clamp = (v: number): number => Math.min(Math.max(0, content - height()), Math.max(0, v));
    let y = start;
    let glide = 0;
    Object.defineProperties(el, {
      scrollTop: {
        get: () => (y = clamp(y)),
        set(v: number) {
          cancelAnimationFrame(glide);
          y = clamp(v);
        },
      },
      clientHeight: { get: height },
      scrollHeight: { get: () => Math.max(content, height()) },
    });
    el.scrollBy = ((by: ScrollToOptions) => {
      const from = el.scrollTop;
      const to = clamp(from + (by.top ?? 0));
      if (by.behavior !== "smooth") return void (el.scrollTop = to);
      cancelAnimationFrame(glide);
      const began = clock.now;
      const go = (): void => {
        const t = Math.min(1, (clock.now - began) / 250);
        y = clamp(from + (to - from) * t);
        if (t < 1) glide = requestAnimationFrame(go);
      };
      glide = requestAnimationFrame(go);
    }) as typeof el.scrollBy;
    el.getBoundingClientRect = () => box(edges()[0] - windowY, edges()[1] - windowY);
    parent.append(el);
    return el;
  }
  /** A page that gives way to the keyboard. */
  const page = (): readonly [number, number] => [0, layout - keyboard()];

  function place(el: HTMLElement, within: HTMLElement | undefined, top: number, height = 40): void {
    el.getBoundingClientRect = () => {
      const moved = parseFloat(el.style.transform.replace("translateY(", "")) || 0;
      const at = moved + (within ? within.getBoundingClientRect().top + top - within.scrollTop : top - windowY);
      return box(at, at + height);
    };
  }
  const shows = (el: HTMLElement): readonly [number, number] => {
    const { top, bottom } = el.getBoundingClientRect();
    return [Math.round(top), Math.round(bottom)];
  };
  const type = (el: HTMLElement): void => void el.dispatchEvent(new Event("input", { bubbles: true }));
  /** The top of the element, frame by frame. */
  const watch = (el: HTMLElement, ms = 600): number[] => {
    const seen: number[] = [];
    for (let t = 0; t < ms; t += 16) {
      advance(16);
      seen.push(shows(el)[0]);
    }
    return seen;
  };

  test("the field before, scrolled out at the top, comes to rest under a sticky title bar, not behind it", () => {
    stop = installKeyboard();
    const form = area(document.body, page, 2000, 600);
    const bar = document.createElement("header");
    bar.style.position = "sticky";
    bar.getBoundingClientRect = () => box(0, 52);
    form.append(bar);
    const hit = document.elementsFromPoint;
    document.elementsFromPoint = (_x, y) => (y < 52 ? [bar, form] : [form]);
    const low = input("low", form);
    const high = input("high", form);
    place(low, form, 800);
    place(high, form, 300);
    low.focus();
    raise(384);
    high.focus();
    advance(600);
    document.elementsFromPoint = hit;
    expect(shows(high)).toEqual([68, 108]);
  });

  test("a wrapper with no room for all of it gives way to the field in it", () => {
    stop = installKeyboard();
    const form = area(document.body, page, 1600, 300);
    const card = document.createElement("div");
    card.setAttribute("data-field", "");
    form.append(card);
    place(card, form, 400, 420);
    const el = input("foot", card);
    place(el, form, 770);
    el.focus();
    raise(384);
    expect(shows(el)).toEqual([328, 368]);
  });

  test("a field in a bar that sticks does not make the rows scroll, on focus or while typing", () => {
    stop = installKeyboard();
    for (const edge of ["top", "bottom"] as const) {
      const rows = area(document.body, page, 3000, 1000);
      const bar = document.createElement("div");
      bar.style.position = "sticky";
      bar.style[edge] = "0px";
      const height = 52;
      const at = (): number => (edge === "top" ? 0 : page()[1] - height);
      bar.getBoundingClientRect = () => box(at(), at() + height);
      rows.append(bar);
      const el = input(edge, bar);
      el.getBoundingClientRect = () => box(at() + 6, at() + 46);
      el.focus();
      raise(384);
      for (let i = 0; i < 20; i++) type(el);
      advance(100);
      expect(rows.scrollTop).toBe(1000);
      el.blur();
      viewport.set(714);
      advance(600);
      rows.remove();
    }
  });

  test("a field among the rows of a chat at its end is not carried away by it", () => {
    stop = installKeyboard();
    const chat = area(document.body, page, 2000, 1286);
    chat.setAttribute("data-stack-scroll", "end");
    const el = input("inline", chat);
    place(el, chat, 1400);
    el.focus();
    viewport.set(384);
    expect(new Set(watch(el))).toEqual(new Set([114]));
  });

  test("no room made: from a low field to a high one takes the pan back", () => {
    stop = installKeyboard();
    const low = input("low");
    const high = input("high");
    place(low, undefined, 640, 50);
    place(high, undefined, 100);
    low.focus();
    raise(384);
    expect(shows(low)[1]).toBeLessThanOrEqual(384);
    high.focus();
    advance(600);
    expect(shows(high)).toEqual([100, 140]);
  });

  test("no room made: a keyboard that got lower still counts", () => {
    stop = installKeyboard();
    const low = input("low");
    const high = input("high");
    place(low, undefined, 640, 50);
    place(high, undefined, 100);
    high.focus();
    raise(334);
    raise(384);
    low.focus();
    advance(600);
    expect(shows(low)[1]).toBeLessThanOrEqual(384);
  });

  test("from a field in a sheet straight to one on the page behind it: the page makes room", () => {
    const behind = document.createElement("div");
    behind.getBoundingClientRect = () => box(0, 714);
    behind.toggleAttribute("inert", true);
    document.body.append(behind);
    let room = 0;
    const off = avoidKeyboard(behind, (px) => (room = px));
    stop = installKeyboard();
    const composer = input("composer", behind);
    composer.getBoundingClientRect = () => box(660 - room - windowY, 704 - room - windowY);
    const inSheet = input("sheet");
    inSheet.focus();
    raise(384);
    expect(room).toBe(0);
    behind.toggleAttribute("inert", false);
    composer.focus();
    advance(600);
    expect([room, windowY]).toEqual([330, 0]);
    off();
  });

  test("areas inside one another share the way instead of each going all of it", () => {
    stop = installKeyboard();
    const outer = area(document.body, page, 2000);
    const inner = area(outer, () => [100 - outer.scrollTop, 700 - outer.scrollTop], 1500);
    const el = input("nested", inner);
    place(el, inner, 450);
    el.focus();
    viewport.set(384);
    const seen = watch(el);
    expect(Math.min(...seen)).toBe(seen.at(-1)!);
    expect(shows(el)[1]).toBeLessThanOrEqual(384);
  });

  test("an area the keyboard does not reach stays as it is", () => {
    stop = installKeyboard();
    const list = area(document.body, () => [60, 360], 1500, 400);
    const el = input("above", list);
    place(el, list, 600);
    el.focus();
    raise(384);
    expect(list.scrollTop).toBe(400);
  });

  test("a form left while the keyboard rises stops moving", () => {
    stop = installKeyboard();
    const form = area(document.body, () => [0, 660 - keyboard()], 1200, 500);
    const last = input("last", form);
    place(last, form, 1150);
    const outside = input("outside");
    outside.getBoundingClientRect = () => box(665 - keyboard(), 709 - keyboard());
    last.focus();
    viewport.set(384);
    advance(48);
    const left = form.scrollTop;
    outside.focus();
    advance(600);
    expect(form.scrollTop).toBe(left);
  });

  test("whichever field is typed in after any run of switches, it shows", () => {
    let seed = 3;
    const random = (n: number): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    for (let run = 0; run < 100; run++) {
      document.body.innerHTML = "";
      viewport.set(714);
      const off = installKeyboard();
      const form = area(document.body, page, 1400, 686);
      form.setAttribute("data-stack-scroll", "");
      const fields = [690, 800, 900, 1000, 1100, 1200, 1300].map((top, i) => {
        const el = input(`f${i}`, form);
        place(el, form, top);
        return el;
      });
      fields[random(7)]!.focus();
      viewport.set(384);
      for (let i = 0; i < 6; i++) {
        advance(random(30) * 16);
        fields[random(7)]!.focus();
        if (random(2)) viewport.set(344 + random(3) * 30);
      }
      advance(900);
      const [top, bottom] = shows(document.activeElement as HTMLElement);
      off();
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThanOrEqual(viewport.height);
    }
  });

  test("pinched in, typing leaves the window where the person put it", () => {
    stop = installKeyboard();
    const el = input();
    place(el, undefined, 200);
    el.focus();
    raise(384);
    viewport.set(192, { pinch: 2, offsetTop: 150 });
    windowY = 40;
    type(el);
    expect(windowY).toBe(40);
  });

  describe("what takes the caret out of view without typing", () => {
    // happy-dom's observer never calls; this one does when the test says that something moved.
    const watched = new Set<() => void>();
    const moved = (): void => watched.forEach((tell) => tell());
    let observer: typeof IntersectionObserver;
    let margin = "";
    beforeEach(() => {
      watched.clear();
      observer = globalThis.IntersectionObserver;
      globalThis.IntersectionObserver = class {
        constructor(
          readonly tell: () => void,
          options: IntersectionObserverInit,
        ) {
          margin = options.rootMargin ?? "";
        }
        observe(): void {
          watched.add(this.tell);
        }
        disconnect(): void {
          watched.delete(this.tell);
        }
      } as unknown as typeof IntersectionObserver;
    });
    afterEach(() => void (globalThis.IntersectionObserver = observer));

    const touch = (type: string, clientY: number, target: Element): void => {
      const touches = type === "touchend" ? [] : [{ clientX: 100, clientY }];
      target.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches }));
    };
    const select = (): void => void document.dispatchEvent(new Event("selectionchange"));

    /** Scrolls as someone else would. */
    const scrollTo = (area: HTMLElement, top: number): void => {
      area.scrollTop = top;
      area.dispatchEvent(new Event("scroll"));
    };

    /** A form with a field at `at.top` of its content, focused, the keyboard up. */
    const typing = (): { form: HTMLElement; el: HTMLInputElement; at: { top: number } } => {
      stop = installKeyboard({ dismissOnDrag: false });
      const form = area(document.body, page, 3000);
      const at = { top: 200 };
      const el = input("field", form);
      el.getBoundingClientRect = () => {
        const top = form.getBoundingClientRect().top + at.top - form.scrollTop;
        return box(top, top + 40);
      };
      el.focus();
      raise(384);
      advance(1200);
      return { form, el, at };
    };

    test("a message that appears above the field: it is brought back above the keyboard", () => {
      const { el, at } = typing();
      expect(margin).toBe("0px 0px -330px 0px");
      expect(shows(el)).toEqual([200, 240]);
      at.top = 500;
      moved();
      expect(shows(el)).toEqual([328, 368]);
    });

    test("scrolled away by hand, the field is left there until the person comes back to it", () => {
      const { form, el } = typing();
      touch("touchstart", 300, form);
      scrollTo(form, 900);
      moved();
      touch("touchend", 200, form);
      moved();
      expect(form.scrollTop).toBe(900);
      select();
      expect(shows(el)[0]).toBeGreaterThanOrEqual(0);
    });

    test("scrolled by VoiceOver or a trackpad, which no touch tells of, it is let be as well", () => {
      const { form } = typing();
      advance(1000);
      scrollTo(form, 900);
      moved();
      advance(400);
      expect(form.scrollTop).toBe(900);
    });

    test("iOS scrolls on by itself after the caret moved: once it is done the caret is brought back", () => {
      const { form, el } = typing();
      select();
      for (const top of [60, 120, 400, 700]) {
        advance(48);
        scrollTo(form, top);
      }
      expect(form.scrollTop).toBe(700);
      advance(200);
      expect(shows(el)[0]).toBeGreaterThanOrEqual(0);
      expect(shows(el)[1]).toBeLessThanOrEqual(384);
    });

    test("a caret moved under the finger moves the page only once the finger is up", () => {
      const { form, el, at } = typing();
      touch("touchstart", 220, el);
      touch("touchmove", 190, el);
      at.top = 500;
      select();
      expect(form.scrollTop).toBe(0);
      touch("touchend", 190, el);
      expect(shows(el)).toEqual([328, 368]);
    });

    test("on the way to another field the glide is not cut short", () => {
      const { form } = typing();
      const next = input("next", form);
      place(next, form, 900);
      next.focus();
      const seen = watch(next, 300);
      const again = new Set<number>();
      form.scrollTop = 0;
      next.blur();
      next.focus();
      for (let i = 0; i < 20; i++) {
        moved();
        select();
        advance(16);
        again.add(next.getBoundingClientRect().top);
      }
      expect(seen.at(-1)).toBe(328);
      expect(again.size).toBeGreaterThan(8);
    });

    test("nothing is watched once the keyboard is down", () => {
      const { el } = typing();
      expect(watched.size).toBe(1);
      el.blur();
      viewport.set(714);
      advance(600);
      expect(watched.size).toBe(0);
    });
  });

  test("a page behind a dialog that hides it with aria-hidden stays as it is", () => {
    const behind = document.createElement("div");
    behind.getBoundingClientRect = () => box(0, 714);
    behind.setAttribute("aria-hidden", "true");
    document.body.append(behind);
    let room = 0;
    const off = avoidKeyboard(behind, (px) => (room = px));
    stop = installKeyboard();
    input("in-dialog").focus();
    raise(384);
    expect(room).toBe(0);
    off();
  });
});

describe("drawn by the browser", () => {
  interface Slide {
    readonly el: HTMLElement;
    readonly from: string;
    readonly to: string;
    readonly end: () => void;
    cancelled: boolean;
  }
  let slides: Slide[] = [];
  let width: PropertyDescriptor | undefined;
  beforeEach(() => {
    slides = [];
    width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { value: 402, configurable: true });
    Object.assign(HTMLElement.prototype, { checkVisibility: () => true, getAnimations: () => [] });
    setAnimate(function (this: HTMLElement, frames: { transform: string }[]) {
      let end = (): void => {};
      let fail: (reason: Error) => void = () => {};
      const finished = new Promise<void>((resolve, reject) => {
        end = resolve;
        fail = reject;
      });
      const [from, to] = [frames[0]!.transform, frames.at(-1)!.transform];
      const slide = { el: this, from, to, end, cancelled: false };
      slides.push(slide);
      const cancel = (): void => {
        slide.cancelled = true;
        fail(new Error("cancelled"));
      };
      return { finished, cancel };
    });
  });
  afterEach(() => {
    stop();
    setAnimate(undefined);
    if (width) Object.defineProperty(HTMLElement.prototype, "offsetWidth", width);
    Reflect.deleteProperty(globalThis, "KeyframeEffect");
    for (const name of ["checkVisibility", "getAnimations"]) Reflect.deleteProperty(HTMLElement.prototype, name);
  });

  /** A chat: rows that rest at their end, a bar under them, both in a page that makes room. */
  const chat = () => {
    stop = installKeyboard();
    let room = 0;
    const at = (el: HTMLElement, top: () => number, height: () => number): void => {
      el.getBoundingClientRect = () => ({ top: top(), bottom: top() + height(), height: height() }) as DOMRect;
    };
    const page = document.createElement("main");
    const list = document.createElement("div");
    const rows = document.createElement("div");
    const bar = document.createElement("form");
    const title = document.createElement("header");
    [rows.id, bar.id, title.id] = ["rows", "bar", "title"];
    document.body.append(page);
    page.append(title, list, bar);
    list.append(rows);
    list.style.overflowY = "auto";
    list.setAttribute("data-stack-scroll", "end");
    let scrolledTo = 1400;
    Object.defineProperties(list, {
      clientHeight: { get: () => 600 - room },
      scrollHeight: { value: 2000 },
      scrollTop: {
        get: () => (scrolledTo = Math.min(scrolledTo, 1400 + room)),
        set: (v: number) => void (scrolledTo = Math.max(0, Math.min(v, 1400 + room))),
      },
    });
    at(page, () => 0, () => 714 - room); // prettier-ignore
    at(title, () => 0, () => 53); // prettier-ignore
    at(list, () => 53, () => 600 - room); // prettier-ignore
    at(rows, () => 53 - list.scrollTop, () => 2000); // prettier-ignore
    at(bar, () => 653 - room, () => 61); // prettier-ignore
    const field = input("say", bar);
    at(field, () => 660 - room, () => 40); // prettier-ignore
    const outer = document.createElement("div");
    at(outer, () => 0, () => 714); // prettier-ignore
    avoidKeyboard(outer, (px) => (room = px));
    return { outer, list, rows, bar, field, title, room: () => room };
  };
  const landed = async (): Promise<void> => {
    for (const s of slides.filter((s) => !s.cancelled)) s.end();
    await new Promise((done) => real.setTimeout(done, 0));
  };

  test("the way up: laid out as before, what moves slides, and the page makes its room at the end", async () => {
    const { field, title, room } = chat();
    field.focus();
    viewport.set(384);
    expect(slides.map((s) => [s.el.id, s.from, s.to])).toEqual([
      ["rows", "translateY(0px)", "translateY(-330px)"],
      ["bar", "translateY(0px)", "translateY(-330px)"],
    ]);
    expect(slides.map((s) => s.el.id)).not.toContain(title.id);
    expect(room()).toBe(0);
    expect(field.style.caretColor).toBe("transparent");
    expect(getKeyboardState()).toEqual({ up: true, height: 330, lift: 330 });
    expect(root().hasAttribute("data-stack-gliding")).toBe(true);
    await landed();
    expect(root().hasAttribute("data-stack-gliding")).toBe(false);
    expect(room()).toBe(330);
    expect(cssVar("--stack-keyboard")).toBe("330px");
    expect(field.style.caretColor).toBe("");
    expect(slides.every((s) => s.cancelled)).toBe(true);
  });

  test("the page keeps its own values through all of it, so that what is in it is not restyled for the looks", async () => {
    const { field, outer } = chat();
    const values: string[] = [];
    const { setProperty, removeProperty } = outer.style;
    outer.style.setProperty = function (name: string, value: string) {
      if (name === "--stack-keyboard") values.push(value);
      setProperty.call(this, name, value);
    };
    outer.style.removeProperty = function (name: string) {
      if (name === "--stack-keyboard") values.push("");
      return removeProperty.call(this, name);
    };
    field.focus();
    viewport.set(384);
    await landed();
    expect(values).toEqual(["330px"]);
    field.blur();
    advance(16);
    await landed();
    expect(values).toEqual(["330px", ""]);
  });

  test("the way down: the page has its whole height at once, and what moves slides from where it was", async () => {
    const { bar, field, room } = chat();
    field.focus();
    viewport.set(384);
    await landed();
    slides = [];
    expect(bar.style.willChange).toBe("opacity"); // its layer is kept for the way back
    field.blur();
    advance(16);
    expect(room()).toBe(0);
    expect(slides.map((s) => [s.el.id, s.from, s.to])).toEqual([
      ["rows", "translateY(-330px)", "translateY(0px)"],
      ["bar", "translateY(-330px)", "translateY(0px)"],
    ]);
    await landed();
    expect(bar.style.willChange).toBe("");
    expect(cssVar("--stack-keyboard")).toBe("");
  });

  test("put away while the field in it keeps the focus, an area stays where it is scrolled to", async () => {
    const { list, rows } = chat();
    const line = input("line", rows);
    line.getBoundingClientRect = () => {
      const top = rows.getBoundingClientRect().top + 1950;
      return { top, bottom: top + 20, height: 20 } as DOMRect;
    };
    line.focus();
    viewport.set(384);
    await landed();
    viewport.set(714);
    advance(400);
    await landed();
    expect(cssVar("--stack-keyboard")).toBe("");
    expect(list.scrollTop).toBe(1400);
  });

  test("turned round half way, it goes on from there and never lands twice", async () => {
    const { field, room } = chat();
    field.focus();
    viewport.set(384);
    const up = slides;
    slides = [];
    field.blur();
    advance(16);
    expect(up.every((s) => s.cancelled)).toBe(true);
    await landed();
    expect(room()).toBe(0);
    expect(cssVar("--stack-keyboard")).toBe("");
  });

  /** An animation of the app's on a part, of one property. */
  const animated = (property: string): Animation[] => {
    class Effect {
      getKeyframes = (): unknown[] => [{ offset: 0, easing: "linear", composite: "auto", [property]: "0" }];
    }
    Object.assign(globalThis, { KeyframeEffect: Effect });
    return [{ effect: new Effect() }] as unknown as Animation[];
  };

  test("a part that something else moves already is left to the move by the frame, which starts where it is seen", async () => {
    const { bar, field, room } = chat();
    bar.getAnimations = () => animated("transform");
    field.focus();
    viewport.set(384);
    expect(slides.length).toBe(0);
    advance(600);
    expect(room()).toBe(330);
    field.blur();
    expect(slides.length).toBe(0);
    expect(room()).toBe(330);
    advance(600);
    expect(room()).toBe(0);
  });

  test("the move by the frame sets off once the page has been looked at, not that far into the way", () => {
    const { bar, field, room } = chat();
    bar.getAnimations = () => {
      clock.now += 60; // a page that takes long to lay out
      return animated("transform");
    };
    field.focus();
    viewport.set(384);
    advance(16);
    expect(room()).toBeGreaterThan(0);
    expect(room()).toBeLessThan(330 / 4);
  });

  test("a sheet still on its way in goes the rest of it with the keyboard, in one move, or as it was if that cannot be", () => {
    for (const color of ["rgb(20, 20, 20)", "transparent"]) {
      slides = [];
      const { rows, bar, field } = chat();
      rows.parentElement!.removeAttribute("data-stack-scroll");
      Object.assign(bar.style, { backgroundColor: color, transform: "matrix(1, 0, 0, 1, 0, 90)" });
      const [way] = animated("transform") as [Animation];
      Object.assign(way.effect!, { getComputedTiming: () => ({ endTime: 450 }) });
      let isOver = false;
      Object.assign(way, { transitionProperty: "transform", currentTime: 40, finish: () => (isOver = true) });
      bar.getAnimations = () => (isOver ? [] : [way]);
      const atRest = bar.getBoundingClientRect.bind(bar);
      bar.getBoundingClientRect = () => {
        const { top, bottom, height } = atRest();
        const by = way.currentTime === 40 ? 90 : 0;
        return { top: top + by, bottom: bottom + by, height } as DOMRect;
      };
      field.focus();
      viewport.set(384);
      const drawn = color !== "transparent";
      expect(isOver).toBe(drawn);
      expect(slides.find((s) => s.el.id === "bar")?.from.split(" ")[0]).toBe(drawn ? "translateY(90px)" : undefined);
      if (!drawn) expect(way.currentTime).toBe(40);
      stop();
      document.body.replaceChildren();
    }
  });

  test("a page behind a sheet that closes stays as it is, also when the move is left to the frame", () => {
    // A phone with a 34px home indicator.
    const [computed, rect] = [globalThis.getComputedStyle, HTMLElement.prototype.getBoundingClientRect];
    globalThis.getComputedStyle = ((el: HTMLElement) =>
      el.style.position === "fixed" ? { paddingBottom: "34px" } : computed(el)) as typeof getComputedStyle;
    const page = document.createElement("div");
    // What the page is laid out with, each time the browser has to: less, and a list in it is no longer at its end.
    const insets = new Set<string>();
    HTMLElement.prototype.getBoundingClientRect = function () {
      const own = page.style.getPropertyValue("--stack-safe-bottom");
      insets.add(own || cssVar("--stack-safe-bottom") || "34px");
      return rect.call(this);
    };
    try {
      const { bar } = chat();
      page.getBoundingClientRect = () => ({ top: 0, bottom: 714, height: 714 }) as DOMRect;
      page.toggleAttribute("inert", true);
      document.body.append(page);
      const given: number[] = [];
      avoidKeyboard(page, (px) => given.push(px));
      bar.getAnimations = () => animated("transform"); // the sheet's own way in and out
      document.querySelector<HTMLElement>("#say")!.focus();
      viewport.set(384);
      advance(600);
      page.toggleAttribute("inert", false);
      document.querySelector<HTMLElement>("#say")!.blur();
      viewport.set(714);
      advance(32);
      expect(page.hasAttribute("data-stack-behind")).toBe(true);
      advance(600);
      expect(page.hasAttribute("data-stack-behind")).toBe(false);
      expect(given).toEqual([]);
      expect([...insets]).toEqual(["34px"]);
    } finally {
      globalThis.getComputedStyle = computed;
      HTMLElement.prototype.getBoundingClientRect = rect;
    }
  });

  test("a bar whose colors change as its field gets the focus slides all the same", () => {
    const { bar, field } = chat();
    bar.getAnimations = () => animated("borderTopColor");
    field.focus();
    viewport.set(384);
    expect(slides.length).toBe(2);
  });

  test("a see-through bar does not slide over rows that stay where they are, a solid one does", () => {
    for (const [color, drawn] of [
      ["transparent", 0],
      ["rgb(20, 20, 20)", 1],
    ] as const) {
      slides = [];
      const { rows, bar, field, room } = chat();
      rows.parentElement!.removeAttribute("data-stack-scroll");
      bar.style.backgroundColor = color;
      field.focus();
      viewport.set(384);
      expect(slides.length).toBe(drawn);
      if (drawn === 0) advance(600);
      expect(room()).toBe(drawn === 0 ? 330 : 0);
      stop();
      document.body.replaceChildren();
      viewport.set(714);
    }
  });

  test("the empty box that keeps the bottom inset slides over anything: nothing of it is seen", () => {
    const { rows, bar, field } = chat();
    rows.parentElement!.removeAttribute("data-stack-scroll");
    bar.style.backgroundColor = "transparent";
    bar.setAttribute(INSET_SPACER_ATTRIBUTE, "");
    field.focus();
    viewport.set(384);
    expect(slides.length).toBe(1);
  });

  test("uninstalled on the way, nothing of it is left", () => {
    const { bar, field } = chat();
    field.focus();
    viewport.set(384);
    stop();
    expect(slides.every((s) => s.cancelled)).toBe(true);
    expect(bar.style.willChange).toBe("");
    expect(field.style.caretColor).toBe("");
  });

  test("with the keyboard up a finger cannot drag the window, but scrolls, taps and drags in text are let be", async () => {
    const { rows, bar, field } = chat();
    field.focus();
    viewport.set(384);
    await landed();
    const drag = (target: Element, by: number): boolean => {
      const send = (type: string, clientY: number): Event => {
        const e = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(e, "touches", { value: type === "touchend" ? [] : [{ clientX: 100, clientY }] });
        target.dispatchEvent(e);
        return e;
      };
      send("touchstart", 300);
      const { defaultPrevented } = send("touchmove", 300 + by);
      send("touchend", 300 + by);
      return defaultPrevented;
    };
    expect(drag(bar, -20)).toBe(true);
    expect(drag(bar, 1)).toBe(false);
    expect(drag(rows, -20)).toBe(false);
    expect(drag(field, -20)).toBe(true);
    (field as HTMLInputElement).value = "words";
    (field as HTMLInputElement).setSelectionRange(0, 3);
    expect(drag(field, -20)).toBe(false);
  });
});
