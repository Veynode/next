import { expect, jest, test } from "bun:test";
import type { BenchTab } from "@veynode/protocol";

import { Bench } from "./bench";

const tabs = (...ids: string[]): BenchTab[] => ids.map((id) => ({ id, kind: "details" }));
const idsOf = (bench: Bench) => bench.state.tabs.map(({ id }) => id).join("");

test("a tab takes the place of the blank one it was chosen in, which does not come back when closed", () => {
  const bench = new Bench([{ id: "a", kind: "blank" }, ...tabs("b"), { id: "c", kind: "blank" }], () => {});
  bench.open({ id: "t", kind: "details" }, "a");
  expect(idsOf(bench)).toBe("tbc");
  bench.open({ id: "t", kind: "details" }, "c");
  expect(idsOf(bench)).toBe("tb");
  bench.open({ id: "d", kind: "blank" }, "b");
  expect(idsOf(bench)).toBe("tbd");
  bench.close(["d"]);
  expect(bench.state.canReopen).toBe(false);
});

test("a tab moves to its place, and one that is gone does not come back by it", () => {
  const bench = new Bench(tabs("a", "b", "c"), () => {});
  bench.move("a", 2);
  expect(idsOf(bench)).toBe("bca");
  bench.move("a", 0);
  expect(idsOf(bench)).toBe("abc");
  bench.move("x", 0);
  expect(idsOf(bench)).toBe("abc");
});

test("closed tabs come back one by one, each to its place", () => {
  const said: string[] = [];
  const bench = new Bench(tabs("a", "b", "c", "d"), (now) => said.push(now.map(({ id }) => id).join("")));
  bench.close(["b"]);
  bench.close(["c", "d"]);
  expect(bench.state.canReopen).toBe(true);
  expect([bench.reopen(), bench.reopen(), bench.reopen()]).toEqual(["d", "c", "b"]);
  expect(said).toEqual(["acd", "a", "ad", "acd", "abcd"]);
  expect(bench.state.canReopen).toBe(false);
  expect(() => bench.reopen()).toThrow("no closed tab");
});

test("a tab comes back by its id, whatever was closed after it, and stays where it is when it is asked for again", () => {
  const bench = new Bench(tabs("a", "b", "c", "d"), () => {});
  bench.close(["b", "c"]);
  bench.close(["d"]);
  bench.reopen("b");
  bench.reopen("c");
  expect(idsOf(bench)).toBe("abc");
  expect(bench.reopen("b")).toBe("b");
  expect(idsOf(bench)).toBe("abc");
  expect(() => bench.reopen("x")).toThrow("This tab is gone");
  expect(bench.reopen()).toBe("d");
});

test("tabs closed one after the other come back to their places in whatever order", () => {
  const bench = new Bench(tabs("a", "b", "c", "d", "e"), () => {});
  for (const id of ["a", "b", "c"]) bench.close([id]);
  for (const id of ["a", "b", "c"]) bench.reopen(id);
  expect(idsOf(bench)).toBe("abcde");
  bench.close(["d"]);
  bench.close(["a", "c"]);
  for (const id of ["c", "d", "a"]) bench.reopen(id);
  expect(idsOf(bench)).toBe("abcde");
});

test("Git is there once, and opened again it is not also the closed one", () => {
  const bench = new Bench([], () => {});
  expect(bench.open({ id: "git", kind: "own", app: "git" })).toBe("git");
  expect(bench.open({ id: "git", kind: "own", app: "git" })).toBe("git");
  expect(bench.state.tabs).toEqual([{ id: "git", kind: "own", app: "git" }]);
  bench.close(["git"]);
  bench.open({ id: "git", kind: "own", app: "git" });
  expect(bench.state).toEqual({ tabs: [{ id: "git", kind: "own", app: "git" }], canReopen: false });
});

test("a page keeps its icon while it stays on its site, and says the same one only once", () => {
  const said: (string | undefined)[] = [];
  const bench = new Bench([{ id: "w", kind: "web", url: "http://localhost:3000/a" }], ([tab]) =>
    said.push(tab?.kind === "web" ? tab.icon?.png : "gone"),
  );
  bench.setIcon("w", { png: "icon" });
  bench.setIcon("w", { png: "icon" });
  bench.moveWeb("w", "http://localhost:3000/b", "B");
  expect(said).toEqual(["icon", "icon"]);
  bench.moveWeb("w", "http://localhost:3001/", "Another");
  expect(bench.state.tabs).toEqual([{ id: "w", kind: "web", url: "http://localhost:3001/", title: "Another" }]);
});

test("a closed tab is gone after a minute, unless it came back", () => {
  jest.useFakeTimers();
  try {
    const gone: string[] = [];
    const bench = new Bench(
      tabs("a", "b", "c"),
      () => {},
      ({ id }) => gone.push(id),
    );
    bench.close(["a"]);
    bench.close(["b"]);
    bench.reopen();
    // It says something else of itself while it is closed.
    bench.change("a", (tab) => ({ ...tab }));
    jest.advanceTimersByTime(59_000);
    expect(gone).toEqual([]);
    jest.advanceTimersByTime(2000);
    expect(gone).toEqual(["a"]);
    expect(bench.state.canReopen).toBe(false);
  } finally {
    jest.useRealTimers();
  }
});

test("a web page that has a tab is found there, however its address is written", () => {
  const bench = new Bench([], () => {});
  const id = bench.openWeb("http://localhost:5173");
  bench.change(id, (tab) => ({ ...tab, url: "http://localhost:5173/" }));
  expect(bench.openWeb("localhost:5173")).toBe(id);
  expect(bench.openWeb()).not.toBe(bench.openWeb());
});
