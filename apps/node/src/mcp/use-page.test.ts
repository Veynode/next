import { beforeEach, expect, test } from "bun:test";

import { Bench } from "../bench";
import type { Hand, Thing } from "../bench/web/act";
import type { Look } from "../bench/web/look";
import type { WebPages } from "../bench/web/pages";
import { Consent } from "./consent";
import { pageTools } from "./page-tools";
import { runTool } from "./tool";
import { asksForKey, asksToPress, newOf } from "./use-page";

const SHOP = "https://shop.example/";
const button: Thing = {
  ...{ element: "1", url: SHOP, name: "Look around", words: "", called: 'button "Look around"', kind: "other" },
  ...{ isDisabled: false, isPassword: false, isSearch: false, submits: false, form: null },
} as unknown as Thing;
const field: Thing = { ...button, name: "Street", called: 'textbox "Street"', kind: "text" };
const password: Thing = { ...field, name: "Password", called: 'textbox "Password"', isPassword: true };

let things: Record<number, Thing>;
let url: string;
let document: string;
let asked: string[];
let did: string[];
let answer: string;
let consent: Consent;
/** The page is not at rest before this. */
let settled: Promise<void>;
/** What the thing under the mouse is once that is over it. */
let turned: Thing | undefined;
/** Another page comes while that is read which something has come of. */
let goesOn: boolean;

const look = {
  settled: () => settled,
  isLoaded: true,
  where: () => Promise.resolve({ url, document }),
  shown: () =>
    Promise.resolve({
      ...{ title: "Shop", width: 1280, height: 800, mobile: false, status: 200 },
      content: { width: 1280, height: 800, top: 0, bottom: 800 },
    }),
  still: (does: () => Promise<unknown>) => does(),
  frames: () => Promise.resolve([]),
  errors: () => Promise.resolve(0),
  text: () => {
    if (goesOn && did.length > 0) document = "b";
    return Promise.resolve(["A shop", ...did]);
  },
} as unknown as Look;
let focused: Thing | undefined;
const hand = {
  ...{ came: { windows: [], files: false }, isBusy: false },
  begin: () => Promise.resolve(),
  quiet: () => Promise.resolve(),
  rest: () => Promise.resolve(),
  find: (element: number) => Promise.resolve(things[element]!),
  focused: () => Promise.resolve(focused),
  enter: (thing: Thing) => Promise.resolve(void (focused = thing)),
  click: async (thing: Thing, { isStill }: { isStill?: (now: Thing) => void }) => {
    isStill?.(turned ?? thing);
    did.push(`pressed ${(turned ?? thing).name}`);
  },
  drag: ({ name }: Thing) => Promise.resolve(void did.push(`dragged ${name}`)),
  write: (_thing: Thing, text: string) => Promise.resolve(void did.push(`wrote ${text}`)),
  press: ({ key }: { key: string }) => Promise.resolve(void did.push(`key ${key}`)),
} as unknown as Hand;
const web = {
  isOpen: () => true,
  isClosed: () => false,
  isYours: () => false,
  look: (_id: string, _url: string, does: (look: Look) => Promise<unknown>) => does(look),
  act: (_id: string, _url: string, _who: object, does: (look: Look, hand: Hand) => Promise<unknown>) =>
    does(look, hand),
  asks: () => Promise.resolve(undefined),
  agentBrowser: { run: () => Promise.resolve(`command ${did.push("ran")}`) },
} as unknown as WebPages;

function tools() {
  const ask = (title: string) => {
    asked.push(title);
    return Promise.resolve(title.startsWith("Use ") ? "always" : answer);
  };
  const isVeynode = (at: string) => new URL(at).port === "11421";
  const all = pageTools(new Bench([{ id: "w", kind: "web", url }], () => {}), {
    ...{ web, cwd: "/", isVeynode, isTaken: () => false, consent, ask, pointer: { name: "Agent" } },
  });
  return async (name: string, args = {}) => {
    const { content, isError = false } = await runTool(all, name, { tab: "w", ...args });
    return { text: content.map((part) => (part.type === "text" ? part.text : part.type)).join("\n"), isError };
  };
}

beforeEach(() => {
  things = { 1: button, 2: { ...button, name: "Place order", called: 'button "Place order"' }, 3: field, 4: password };
  [url, document, asked, did, answer, focused, consent] = [SHOP, "a", [], [], "once", undefined, new Consent()];
  [settled, turned, goesOn] = [Promise.resolve(), undefined, false];
});

test("a site is asked for once, also for reading it, and what may buy something each time", async () => {
  const call = tools();
  await call("use_page", { steps: [{ do: "hover", on: { x: 1, y: 1 } }] });
  await call("read_page");
  await call("use_page", { steps: [{ do: "click", on: "e1" }] });
  for (const _ of [1, 2]) await call("use_page", { steps: [{ do: "click", on: "e2" }] });
  const press = "Press “Place order” on shop.example";
  expect(asked).toEqual(["Use shop.example", press, press]);
  expect(did).toEqual(["pressed Look around", "pressed Place order", "pressed Place order"]);
});

test("nothing is asked for while the person lets the agent do all, also what may buy something", async () => {
  const call = tools();
  consent.isBypassed = () => true;
  await call("read_page");
  expect((await call("use_page", { steps: [{ do: "click", on: "e2" }] })).isError).toBe(false);
  expect([asked, did]).toEqual([[], ["pressed Place order"]]);
});

test("a step that is not allowed says which one it is, and those behind it are not done", async () => {
  answer = "no";
  const call = tools();
  await call("use_page", { steps: [{ do: "hover", on: { x: 1, y: 1 } }] });
  await call("read_page");
  const { text, isError } = await call("use_page", {
    steps: [
      { do: "click", on: "e1" },
      { do: "click", on: "e2" },
      { do: "click", on: "e1" },
    ],
  });
  expect(isError).toBe(true);
  expect(text).toStartWith("Step 2 (click e2) failed: The person did not allow this");
  expect(text).toContain("Step 1 is done. Step 3 is not");
  expect(did).toEqual(["pressed Look around"]);
});

test("only one tool at a time does something in a tab", async () => {
  url = "http://localhost:5173/";
  const call = tools();
  await call("read_page");
  const { promise, resolve } = Promise.withResolvers<void>();
  settled = promise;
  const first = call("use_page", { steps: [{ do: "click", on: "e1" }] });
  await new Promise(setImmediate);
  settled = Promise.resolve();
  const second = call("agent_browser", { args: ["click", "@e1"] });
  await new Promise(setImmediate);
  resolve();
  await Promise.all([first, second]);
  expect(did).toEqual(["pressed Look around", "ran"]);
});

test("once the person has stopped the agent, a call that waited for another one does nothing", async () => {
  url = "http://localhost:5173/";
  const call = tools();
  await call("read_page");
  const { promise, resolve } = Promise.withResolvers<void>();
  settled = promise;
  const calls = [1, 2].map(() => call("use_page", { steps: [{ do: "click", on: "e1" }] }));
  consent.release();
  resolve();
  for (const { text } of await Promise.all(calls)) expect(text).toContain("The person has stopped this");
  expect(did).toEqual([]);
});

test("what may buy something is not pressed by another way, or when it says so only under the mouse", async () => {
  answer = "no";
  things[1] = { ...button, submits: true, form: "post" };
  const call = tools();
  await call("use_page", { steps: [{ do: "hover", on: { x: 1, y: 1 } }] });
  await call("read_page");
  const use = async (step: object) => (await call("use_page", { steps: [step] })).text;
  expect(await use({ do: "type", on: "e2", text: "x" })).toStartWith("Nothing is typed into");
  expect(await use({ do: "drag", on: "e1", to: "e1" })).toStartWith("The person did not allow this");
  things[1] = button;
  turned = things[2];
  expect(await use({ do: "click", on: "e1" })).toStartWith('It is button "Place order" now');
  expect(did).toEqual([]);
});

test("what is read while another page comes is not told, as nobody has allowed that one", async () => {
  const call = tools();
  await call("read_page");
  goesOn = true;
  const { text } = await call("use_page", { steps: [{ do: "click", on: "e1" }] });
  expect(did).toEqual(["pressed Look around"]);
  expect(text).toContain("just become another one");
  expect(text).not.toContain("pressed");
});

test("a mark of another document hits nothing", async () => {
  url = "http://localhost:5173/";
  const call = tools();
  await call("read_page");
  document = "b";
  const { text } = await call("use_page", { steps: [{ do: "click", on: "e1" }] });
  expect(text).toStartWith("The page is another one now");
  expect(did).toEqual([]);
});

test("a password of the person's is not typed, in no way, but one of a page of this computer is", async () => {
  const call = tools();
  await call("use_page", { steps: [{ do: "hover", on: { x: 1, y: 1 } }] });
  await call("read_page");
  expect((await call("use_page", { steps: [{ do: "type", on: "e4", text: "x" }] })).text).toContain("ask_secret");
  focused = password;
  expect((await call("use_page", { steps: [{ do: "type", text: "x" }] })).text).toContain("ask_secret");
  expect((await call("use_page", { steps: [{ do: "key", key: "x" }] })).text).toContain("ask_secret");
  expect(did).toEqual([]);
  url = "http://localhost:5173/";
  things[4] = { ...password, url };
  const own = tools();
  await own("read_page");
  await own("use_page", { steps: [{ do: "type", on: "e4", text: "x" }] });
  expect(did).toEqual(["wrote x"]);
});

test("Veynode's own page is not for an agent to press in", async () => {
  url = "http://localhost:11421/";
  const { text, isError } = await tools()("use_page", { steps: [{ do: "click", on: { x: 1, y: 1 } }] });
  expect([isError, asked, did]).toEqual([true, [], []]);
  expect(text).toContain("only the person's");
});

test("what is asked about: a form that sends, and words that say it in any of the languages", () => {
  const called = (name: string, more: Partial<Thing> = {}) => asksToPress({ ...button, name, ...more });
  for (const name of [
    ...[
      "Pay now",
      "Buy",
      "Check out",
      "DELETE",
      "Reply",
      "Sell BTC",
      "Empty Trash",
      "Close account",
      "Antworten",
      "Jetzt kaufen",
      "Zahlungspflichtig bestellen",
      "Löschen",
      "Envoyer",
    ],
    // The third has a letter in it that nobody sees.
    ...[
      "Supprimer",
      "Comprar ahora",
      "P\u200bay",
      "Kostenpflichtig buchen",
      "Eliminar",
      "立即购买",
      "刪除",
      "确认",
      "注文を確定する",
      "送信",
      "削除",
      "回复",
    ],
  ])
    expect([name, called(name)]).toEqual([name, true]);
  for (const name of [
    "Next",
    "Payments overview",
    "Border",
    "Postcard",
    "Trash",
    "Close",
    "Menü",
    "Suivant",
    "下一页",
    "次へ",
  ])
    expect([name, called(name)]).toEqual([name, false]);
  expect(called("Go", { submits: true, form: "post" })).toBe(true);
  expect(called("Go", { submits: true, form: "get" })).toBe(false);
  expect(called("", { called: "button" })).toBe(true);
});

test("Enter in a form that sends is asked about, and in a search it is not", () => {
  expect(asksForKey("Enter", { ...field, form: "post" })).toBe(true);
  expect(asksForKey("Enter", { ...field, form: null })).toBe(true);
  expect(asksForKey("Enter", { ...field, form: null, isSearch: true })).toBe(false);
  expect(asksForKey("Enter", { ...field, form: "get" })).toBe(false);
  expect(asksForKey("Tab", { ...field, form: "post" })).toBe(false);
  expect(asksForKey(" ", things[2])).toBe(true);
});

test("a line is new when there are more of it than before, wherever it is now", () => {
  expect(newOf(["a", "  b"], ["b", "a", "a", "c"])).toEqual(["New on it:", "a", "c"]);
  expect(newOf(["a"], ["a"])).toEqual([]);
  expect(newOf([], ["x".repeat(3_000), "y".repeat(3_000)]).at(-1)).toBe("(1 more lines: read_page has them)");
});
