import { beforeEach, expect, test } from "bun:test";

import { Hand, type Held, keyOf } from "./act";
import type { Fields } from "./cdp";
import type { Look } from "./look";

/** What the browser was told to do with a hand, and what it does then. */
let did: string[];
let on: Record<string, () => Promise<void>>;
let isMobile: boolean;
/** What is on top at any place is a frame. */
let isFrame: boolean;
/** Something else is on top there. */
let isCovered: boolean;
let look: Look;
let onShow: (isDown: boolean) => void;

const button = { kind: "other", type: "button", submits: false, form: null, tag: "button", words: "Save" };
/** By a word in what is run there. */
const RUNS: [RegExp, () => unknown][] = [
  [/isConnected/, () => true],
  [/contains|=== this/, () => !isCovered],
  [/isDisabled/, () => ({ ...button, isDisabled: false, isPassword: false, isSearch: false })],
  [/fencedframe/, () => isFrame],
];
const answers: Record<string, (params: Fields) => Fields> = {
  "DOM.resolveNode": () => ({ object: { objectId: "o" } }),
  "DOM.describeNode": () => ({ node: { backendNodeId: 1, nodeName: "BUTTON" } }),
  "DOM.getNodeForLocation": () => ({ backendNodeId: 1, frameId: "main" }),
  "DOM.getContentQuads": () => ({ quads: [[0, 0, 20, 0, 20, 20, 0, 20]] }),
  "Page.getLayoutMetrics": () => ({ cssVisualViewport: { clientWidth: 300, clientHeight: 300, pageX: 0, pageY: 0 } }),
  "Accessibility.getPartialAXTree": () => ({
    nodes: [{ ignored: false, role: { value: "button" }, name: { value: "Save" } }],
  }),
  "Runtime.callFunctionOn": ({ functionDeclaration, returnByValue }) => {
    const value = RUNS.find(([what]) => what.test(functionDeclaration as string))?.[1]();
    return { result: returnByValue ? { value } : { objectId: "o" } };
  },
};

beforeEach(() => {
  [did, on, isMobile, isFrame, isCovered, onShow] = [[], {}, false, false, false, () => {}];
  look = {
    main: "main",
    where: () => Promise.resolve({ url: "https://shop.example/", document: "a" }),
    inside: () => Promise.resolve([]),
    world: () => Promise.resolve(1),
    shown: () => Promise.resolve({ mobile: isMobile }),
    ask: async (method: string, params: Fields = {}) => {
      if (method.startsWith("Input.")) {
        did.push(params.type as string);
        await on[params.type as string]?.();
      }
      return answers[method]?.(params) ?? {};
    },
  } as unknown as Look;
});
async function handOn(): Promise<Hand> {
  const tab: Held = {
    show: ({ isDown }) => (onShow(isDown), false),
    ...{ dialog: () => undefined, usedAt: () => 0, pressed: () => {} },
  };
  const hand = new Hand(look, tab);
  await hand.begin();
  return hand;
}
const once = { double: false, right: false, isStill: undefined };

test("nothing is pressed once another page has come in the place of the one it was meant for", async () => {
  const hand = await handOn();
  let isAnother = false;
  hand.may = () => (isAnother ? Promise.reject(new Error("another")) : Promise.resolve());
  const thing = await hand.find(1);
  onShow = (isDown) => void (isAnother = isDown);
  await expect(hand.click(thing, once)).rejects.toThrow("another");
  await expect(hand.press(keyOf("Enter"))).rejects.toThrow("another");
  expect(did).toEqual(["mouseMoved"]);
});

test("it is looked at again before each press", async () => {
  const hand = await handOn();
  let count = 0;
  const isStill = () => {
    if (++count === 2) throw new Error("says something else");
  };
  await expect(hand.click(await hand.find(1), { ...once, double: true, isStill })).rejects.toThrow("something else");
  expect(did).toEqual(["mouseMoved", "mousePressed", "mouseReleased"]);
});

test("what comes up under the mouse is not pressed in the place of what was meant", async () => {
  const hand = await handOn();
  const thing = await hand.find(1);
  on.mouseMoved = () => Promise.resolve(void (isCovered = true));
  await expect(hand.click(thing, once)).rejects.toThrow("is covered by");
  expect(did).toEqual(["mouseMoved"]);
});

test("a frame that runs apart is not pressed, neither at a place nor within a thing", async () => {
  const hand = await handOn();
  const thing = await hand.find(1);
  isFrame = true;
  await expect(hand.at({ x: 5, y: 5 })).rejects.toThrow("frame of another site");
  await expect(hand.click(thing, once)).rejects.toThrow("frame of another site");
  expect(did).toEqual([]);
});

test("a finger that scrolls by so little that it would tap does nothing", async () => {
  isMobile = true;
  await expect((await handOn()).scroll(undefined, -3)).rejects.toThrow("taps");
  expect(did).toEqual([]);
});

test("a finger does not wait for the answer of a page that is gone", async () => {
  isMobile = true;
  const hand = await handOn();
  on.touchStart = () => {
    const frame = { id: "main", loaderId: "b" };
    queueMicrotask(() => look.onEvent?.({ method: "Page.frameNavigated", params: { frame }, sessionId: "s" }));
    return new Promise(() => {});
  };
  await hand.click(await hand.find(1), once);
  expect(did).toEqual(["touchStart", "touchEnd"]);
});

test("a key is told as the browser wants it, and the clipboard's are not for an agent", () => {
  expect(keyOf("Shift+Tab")).toEqual({ key: "Tab", code: "Tab", keyCode: 9, modifiers: 8 });
  expect(keyOf("Meta+a")).toMatchObject({ key: "a", code: "KeyA", keyCode: 65, modifiers: 4 });
  expect(keyOf("+")).toMatchObject({ key: "+", modifiers: 0 });
  expect(keyOf("Space").key).toBe(" ");
  // The last ones would be an Enter that nobody is asked about.
  for (const written of ["Return", "Hyper+A", "ab", "\r", "Shift+\n"])
    expect(() => keyOf(written)).toThrow("There is no key");
  for (const written of ["Meta+V", "Control+c"]) expect(() => keyOf(written)).toThrow("clipboard");
});

test("a shortcut does what it says, by the key of either system where an agent may not know which it is", async () => {
  const hand = await handOn();
  const told: unknown[] = [];
  answers["Input.dispatchKeyEvent"] = ({ type, commands }) => {
    if (type !== "keyUp") told.push(commands);
    return {};
  };
  for (const written of ["Meta+a", "Control+A", "Control+Shift+z", "Meta+Backspace"]) await hand.press(keyOf(written));
  delete answers["Input.dispatchKeyEvent"];
  const cleared = process.platform === "darwin" ? ["deleteToBeginningOfLine"] : undefined;
  expect(told).toEqual([["selectAll"], ["selectAll"], ["redo"], cleared]);
});
