import { expect, test } from "bun:test";

import { addressIn, Limits, type Window } from "./computer-limits";

/** A browser as agent-desktop tells of it: what its address field says, unless it has none. */
function browser(address: string | undefined, title: string) {
  const window: Window = { id: "w1", app_name: "Safari", title, is_focused: true };
  const state = { address, window, asked: [] as string[] };
  const ask = async (command: string) => {
    state.asked.push(command);
    if (command === "list_windows") return [state.window];
    if (command === "get") return { value: state.address };
    const page = { role: "webarea", children: [{ role: "textfield", ref_id: "@s:e2", value: "bank.example" }] };
    const field = { role: "textfield", ref_id: "@s:e1", value: state.address };
    return { tree: { role: "window", children: [page, ...(state.address === undefined ? [] : [field])] } };
  };
  const limits = new Limits({
    isVeynode: (url) => new URL(url).port === "4480",
    closed: () => ["bank.example"],
    windowPid: () => 7,
  });
  const why = (acts: boolean, app = "Safari") =>
    limits.check(ask, { app, window_id: "w1" }, acts).then(
      () => undefined,
      (error: Error) => error.message,
    );
  return { state, why };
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
});

test("a window is looked through once, and after that only its field is read", async () => {
  const { state, why } = browser("news.example", "News");
  await why(true);
  await why(true);
  expect(state.asked).toEqual(["snapshot", "get"]);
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
