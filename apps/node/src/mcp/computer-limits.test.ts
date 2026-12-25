import { expect, setSystemTime, test } from "bun:test";

import { addressIn, Limits, type Window } from "./computer-limits";

/** A browser as agent-desktop tells of it: what its address field says, unless it has none. */
function browser(address: string | undefined, title: string, app_name = "Safari") {
  const window: Window = { id: "w1", app_name, title, is_focused: true };
  const state = { address, window, asked: [] as string[], isSlow: false, waited: 0 };
  const ask = async (command: string, { timeout_ms }: Record<string, unknown>) => {
    state.asked.push(command);
    if (command === "list_windows") return [state.window];
    if (state.isSlow) {
      state.waited = Number(timeout_ms);
      setSystemTime(Date.now() + state.waited);
      throw new Error("TIMEOUT");
    }
    if (command === "get") return { value: state.address };
    const page = { role: "webarea", children: [{ role: "textfield", ref_id: "@s:e2", value: "bank.example" }] };
    const field = { role: "textfield", ref_id: "@s:e1", value: state.address };
    return { tree: { role: "window", children: [page, ...(state.address === undefined ? [] : [field])] } };
  };
  const limits = new Limits({
    isVeynode: (url) => new URL(url).port === "4480",
    closed: () => ["bank.example", "google.com"],
    windowPid: () => 7,
  });
  const why = (acts: boolean, app = app_name) =>
    limits.check(ask, { app, window_id: "w1" }, acts).then(
      () => undefined,
      (error: Error) => error.message,
    );
  return { state, why, titles: (windows: Window[]) => limits.withoutTitles(ask, windows) };
}

test("an address is read as browsers write it, and words are none", () => {
  const hosts = ["\u200ebank.example", "https://bank.example/a?b", "view-source:https://bank.example", "[::1]:80"];
  expect(hosts.map((text) => addressIn(text)?.hostname)).toEqual([
    "bank.example",
    "bank.example",
    "bank.example",
    "[::1]",
  ]);
  for (const text of ["", "banks near me", "chrome://newtab", "about:blank"]) expect(addressIn(text)).toBeUndefined();
});

test("what a page has in its own fields is not its address, and where there is none its title counts", async () => {
  expect(await browser("news.example", "News").why(false)).toBeUndefined();
  expect(await browser(undefined, "News").why(true)).toBeUndefined();
  expect(await browser(undefined, "My Bank - Accounts").why(false)).toContain("bank.example");
  expect(await browser("what I look for", "My Bank").why(false)).toContain("bank.example");
  expect(await browser(undefined, "Veynode").why(true)).toContain("only the person's");
  expect(await browser(undefined, "Veynode").why(false)).toBeUndefined();
});

test("a page of this computer whose port is left out is not used, as it may be Veynode's", async () => {
  expect(await browser("localhost", "Shop").why(true)).toContain("may be Veynode");
  expect(await browser("localhost", "Shop").why(false)).toBeUndefined();
  expect(await browser("localhost:5173", "Shop").why(true)).toBeUndefined();
  expect(await browser("shop.localhost", "Shop", "Google Chrome").why(true)).toBeUndefined();
});

test("a window is looked through once, and after that only its field is read", async () => {
  const { state, why } = browser("news.example", "News");
  await why(true);
  await why(true);
  expect(state.asked).toEqual(["list_windows", "snapshot", "get"]);
  state.address = "bank.example";
  expect(await why(true)).toContain("bank.example");
});

test("Veynode's own window is known by its process where its program has only the name of Electron", async () => {
  const { state, why } = browser(undefined, "");
  state.window = { id: "w1", app_name: "electron", pid: 7 };
  expect(await why(true, "electron")).toContain("only the person's");
  state.window.pid = 8;
  expect(await why(true, "electron")).toBeUndefined();
  expect(await why(true, "Notes")).toBeUndefined();
});

test("a browser that does not answer in time is not gone by its title, and gets longer the next time", async () => {
  const { state, why, titles } = browser("localhost:4480/next", "Fix the login", "Google Chrome");
  state.isSlow = true;
  try {
    for (const acts of [true, false]) expect(await why(acts)).toContain("did not say in time");
    expect(state.waited).toBeGreaterThan(5000);
    // All windows together take no longer than a few of them.
    const begun = Date.now();
    const told = await titles(Array.from({ length: 8 }, (_, i) => ({ ...state.window, id: `t${i}` })));
    expect(Date.now() - begun).toBeLessThan(4000);
    expect(JSON.stringify(told)).not.toContain("Fix the login");
    state.isSlow = false;
    expect(await titles([{ ...state.window, id: "t9" }])).toMatchObject([{ title: "Fix the login" }]);
    expect(await why(true)).toContain("only the person's");
  } finally {
    setSystemTime();
  }
});

test("the browser's own name in a title is not the site's", async () => {
  for (const title of ["New Tab - Google Chrome", "New Tab - Google Chrome - Ada (Work)"])
    expect(await browser("", title, "Google Chrome").why(true)).toBeUndefined();
  expect(await browser("", "cats - Google Search - Google Chrome", "Google Chrome").why(true)).toContain("google.com");
});

test("an app is known by the name it has, however an agent writes it", async () => {
  const { state, why } = browser("bank.example", "Accounts", "Orion");
  for (const app of ["com.example.browser", "Ori\u00adon"]) expect(await why(false, app)).toContain("bank.example");
  state.window = { id: "w1", app_name: "Veynode", pid: 9 };
  for (const app of ["Vey\u00adnode", "V\u00e9ynode", "org.example.other"])
    expect(await why(true, app)).toContain("only the person's");
  state.window = { id: "w1", app_name: "Shell", pid: 7 };
  expect(await why(true, "Shell")).toContain("only the person's");
});
