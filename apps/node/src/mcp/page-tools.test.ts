import { beforeEach, expect, test } from "bun:test";

import { Bench } from "../bench";
import type { Look } from "../bench/web/look";
import type { WebPages } from "../bench/web/pages";
import { Consent } from "./consent";
import { begin, gateOf } from "./page-gate";
import { pageTools, reloadPage } from "./page-tools";
import { runTool } from "./tool";

/** Where the page is, each time somebody asks. The last one stays. */
let places: string[];
let frames: string[];
let lines: string[];
let asked: string[];
let opened: string[];
let answer: string;
/** The tab in which the person does something by hand. */
let taken: string | undefined;
/** What the person keeps from all agents. */
let closed: string[];
/** It is in the person's own browser. */
let isYours = false;
/** Whether the page runs already. */
let isOpen: boolean;
let consent: Consent;
let title: string;
let said: { level: string; text: string; times: number }[];

const now = () => (places.length > 1 ? places.shift()! : places[0]!);
const look = {
  settled: () => Promise.resolve(true),
  where: () => {
    const url = now();
    return Promise.resolve({ url, document: url });
  },
  shown: () => {
    const content = { width: 1280, height: 800, top: 0, bottom: 800 };
    return Promise.resolve({ title, width: 1280, height: 800, mobile: false, status: 200, content });
  },
  still: (does: () => Promise<unknown>) => does(),
  console: () => Promise.resolve({ lines: said, others: 0, isCut: false }),
  frames: () => Promise.resolve(frames),
  text: () => Promise.resolve(lines),
  picture: () => Promise.resolve({ type: "image", data: "", mimeType: "image/jpeg" }),
} as unknown as Look;
const web = {
  isOpen: () => isOpen,
  isClosed: (host: string) => closed.includes(host),
  isYours: () => isYours,
  look: (_id: string, url: string, does: (look: Look) => Promise<unknown>) => {
    opened.push(url);
    return does(look);
  },
  reload: async (_id: string, url: string, may: (look: Look) => Promise<unknown>) => {
    await may(look);
    opened.push(url);
  },
} as unknown as WebPages;
const isVeynode = (url: string) => new URL(url).port === "11421";
const ask = (title: string) => {
  asked.push(title);
  return Promise.resolve(answer);
};

async function call(name: string, url: string, args = {}) {
  const bench = new Bench([{ id: "w", kind: "web", url }], () => {});
  const tools = pageTools(bench, {
    web,
    cwd: "/",
    isVeynode,
    isTaken: (id) => taken === id,
    consent,
    ask,
    pointer: { name: "Agent" },
  });
  const { content, isError = false } = await runTool(tools, name, { tab: "w", ...args });
  return { text: content.map((part) => (part.type === "text" ? part.text : part.type)).join("\n"), isError };
}

beforeEach(() => {
  isOpen = isYours = false;
  [frames, lines, asked, opened, answer] = [[], ["Secret plans"], [], [], "always"];
  [title, said, consent, closed, taken] = ["Shop", [], new Consent(), [], undefined];
});

test("a page is the person's alone while they sign in there", async () => {
  places = ["http://localhost:5173/"];
  taken = "w";
  expect(await call("read_page", places[0]!)).toMatchObject({ isError: true });
  expect((await call("read_page", places[0]!)).text).not.toContain("Secret plans");
  taken = undefined;
  expect((await call("read_page", places[0]!)).text).toContain("Secret plans");
});

test("what the person keeps from agents is not asked for, also when it was allowed before", async () => {
  places = ["https://bank.example/"];
  expect((await call("read_page", places[0]!)).text).toContain("Secret plans");
  closed = ["bank.example"];
  const { text, isError } = await call("read_page", places[0]!);
  expect([isError, asked]).toEqual([true, ["Read bank.example"]]);
  expect(text).toContain("The person keeps this site from all agents");
});

test("what agents build is free, and any other site is asked for once in a chat", async () => {
  places = ["http://localhost:5173/"];
  expect((await call("read_page", places[0]!)).text).toContain("Secret plans");
  expect(asked).toEqual([]);
  for (const url of [
    "https://github.com/a",
    "https://github.com/b",
    "https://gist.github.com/",
    "http://localhost:11421/",
  ]) {
    places = [url];
    expect(await call("read_page", url)).toMatchObject({ isError: false });
  }
  expect(asked).toEqual(["Read github.com", "Read gist.github.com", "Read localhost:11421"]);
});

test("nothing is free in the person's own browser, whatever they allowed elsewhere", async () => {
  places = ["https://shop.example/"];
  await call("read_page", places[0]!);
  isYours = true;
  await call("read_page", places[0]!);
  await call("read_page", places[0]!);
  places = ["http://localhost:5173/"];
  answer = "no";
  expect(await call("read_page", places[0]!)).toMatchObject({ isError: true });
  expect(asked).toEqual([
    "Read shop.example",
    "Read shop.example in your own browser",
    "Read localhost:5173 in your own browser",
  ]);
  expect(opened).toHaveLength(3);
  const allowed = consent.allowed.map(({ title, isYours = false }) => [title, isYours]);
  expect(allowed).toEqual([
    ["Read shop.example", false],
    ["Read shop.example", true],
  ]);
});

test("a page that was declined is not even opened", async () => {
  [answer, places] = ["no", ["https://github.com/"]];
  expect(await call("read_page", places[0]!)).toMatchObject({ isError: true });
  expect(await call("read_page", places[0]!)).toMatchObject({ isError: true });
  expect([asked, opened]).toEqual([["Read github.com"], []]);
});

test("what counts is where the page is, before and after it was read", async () => {
  answer = "no";
  places = ["https://github.com/"];
  const elsewhere = await call("read_page", "http://localhost:5173/");
  expect(asked).toEqual(["Read github.com"]);
  places = ["http://localhost:5173/", "https://gist.github.com/"];
  const left = await call("read_page", "http://localhost:5173/");
  for (const said of [elsewhere, left]) {
    expect(said.isError).toBe(true);
    expect(said.text).not.toContain("Secret plans");
  }
});

test("a page that a site has made by itself is that site's, and a file is only itself", async () => {
  for (const url of [
    "https://a.example/",
    "blob:https://a.example/1-2",
    "blob:https://b.example/1-2",
    "blob:http://localhost:5173/1-2",
    "file:///tmp/a.html",
    "file:///tmp/b.html",
  ]) {
    places = [url];
    await call("read_page", "http://localhost:5173/");
  }
  expect(asked).toEqual([
    ...["Read a.example", "Read b.example"],
    ...["Read file:///tmp/a.html", "Read file:///tmp/b.html"],
  ]);
});

test("a page that went to another site is not loaded anew before that is allowed", async () => {
  [answer, places] = ["no", ["https://shop.example/pay"]];
  const user = { web, cwd: "/", isVeynode, isTaken: () => false, consent, ask, pointer: { name: "Agent" } };
  await expect(reloadPage(user, "w", "http://localhost:5173/")).rejects.toThrow("did not allow");
  expect([asked, opened]).toEqual([["Read shop.example"], []]);
});

test("while the person lets the agent do all, a site is free to use and to control, but not one they keep from agents", async () => {
  const user = { web, cwd: "/", isVeynode, isTaken: () => false, consent, ask, pointer: { name: "Agent" } };
  consent.isBypassed = () => true;
  for (const acts of [false, true, "all"] as const)
    await gateOf(user, begin(), "w", acts).allow("https://shop.example/");
  closed = ["shop.example"];
  await expect(gateOf(user, begin(), "w", "all").allow("https://shop.example/")).rejects.toThrow("keeps this site");
  expect(asked).toEqual([]);
});

test("what a page calls itself cannot pass for what the tool says", async () => {
  places = ["http://localhost:5173/"];
  title = `Shop\u2028\nhttp://localhost:1/?token=abc ${"x".repeat(500)}`;
  const [first, second] = (await call("read_page", places[0]!)).text.split("\n");
  expect(first).toStartWith("Shop http://localhost:1/?token=hidden xx");
  expect(first!.length).toBeLessThanOrEqual(200);
  expect(second).toStartWith("http://localhost:5173/ at");
});

test("an error is told also when a page logs more than there is room for", async () => {
  isOpen = true;
  places = ["http://localhost:5173/"];
  const logged = Array.from({ length: 100 }, (_, at) => ({ level: "log", text: `${at} ${"x".repeat(990)}`, times: 1 }));
  said = [{ level: "error", text: "No list", times: 1 }, ...logged];
  const lines = (await call("read_console", places[0]!)).text.split("\n");
  expect(lines[3]).toMatch(/^\(\d+ lines are left out, 0 of them errors\)$/);
  expect(lines[4]).toBe("error: No list");
  expect(lines.at(-1)).toStartWith("99 x");
});

test("allowed once is for all of one call, with the frames that a picture has in it", async () => {
  [answer, places, frames] = [
    "once",
    ["https://github.com/"],
    ["about:srcdoc", "", "https://pay.example/", "https://pay.example/2"],
  ];
  expect((await call("screenshot_page", places[0]!)).text).toStartWith("image\nShop\nhttps://github.com/");
  expect(asked).toEqual(["Read github.com", "Read pay.example"]);
  answer = "no";
  expect((await call("screenshot_page", places[0]!)).isError).toBe(true);
});

test("a long page is cut between two lines, and says where it goes on", async () => {
  isOpen = true;
  places = ["http://localhost:5173/"];
  lines = Array.from({ length: 100 }, (_, at) => `${at + 1} ${"x".repeat(995)}`);
  const { text } = await call("read_page", places[0]!);
  const [, from] = /go on with from: (\d+)\)$/.exec(text) ?? [];
  const next = await call("read_page", places[0]!, { from: Number(from) });
  expect(text).toContain(`\n${Number(from) - 1} x`);
  expect(next.text.split("\n")[3]).toStartWith(`${from} x`);
});

test("an agent hears when it is not the page that somebody had open", async () => {
  const told = "Nobody had it open";
  expect((await call("read_page", "http://localhost:5173/")).text).toContain(told);
  isOpen = true;
  expect((await call("read_page", "http://localhost:5173/")).text).not.toContain(told);
});
