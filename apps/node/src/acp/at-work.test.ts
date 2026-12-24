import { expect, test } from "bun:test";
import type { BenchTab } from "@veynode/protocol";

import { Bench } from "../bench";
import { AtWork } from "./at-work";

const desktop: BenchTab = { id: "desktop", kind: "desktop" };
const app = (id: string): BenchTab => ({ id, kind: "app", appId: id, title: "Phone", server: "phones" });

function setup(tabs: BenchTab[] = []) {
  const bench = new Bench(tabs, () => {});
  const told: (string | null)[] = [];
  const atWork = new AtWork(bench, (tab) => told.push(tab));
  return { bench, told, atWork, shown: () => bench.state.tabs.map(({ id }) => id) };
}

test("what the agent uses has a tab, which stays closed for the turn once the person has closed it", () => {
  const { bench, told, atWork, shown } = setup();
  atWork.uses(desktop);
  atWork.uses(desktop);
  expect([shown(), told]).toEqual([["desktop"], ["desktop"]]);
  bench.close(["desktop"]);
  atWork.uses(desktop);
  expect(shown()).toEqual([]);
  atWork.end();
  atWork.uses(desktop);
  expect([shown(), told]).toEqual([["desktop"], ["desktop", null, "desktop"]]);
  bench.end();
});

test("an App that comes anew takes the place of the one before, but not of one the person has opened", () => {
  const { bench, atWork, shown } = setup([app("theirs")]);
  atWork.uses(app("first"));
  atWork.uses(app("second"));
  expect(shown()).toEqual(["theirs", "second"]);
  bench.end();
});

test("those from the turns before go once the agent uses something else, but not those of this turn", () => {
  const { bench, atWork, shown } = setup([app("theirs")]);
  atWork.uses(desktop);
  atWork.end();
  expect(shown()).toEqual(["theirs", "desktop"]);
  atWork.uses({ ...app("phone"), server: "others" } as BenchTab);
  expect(shown()).toEqual(["theirs", "phone"]);
  atWork.uses(desktop);
  expect(shown()).toEqual(["theirs", "phone", "desktop"]);
  bench.end();
});

test("a page the agent opens takes the place of its earlier one of the same site, but of no other", () => {
  const { bench, atWork, shown } = setup();
  const theirs = bench.openWeb("http://localhost:5173/theirs");
  const opens = (url: string) => {
    const id = bench.openWeb(url);
    atWork.opens(bench.state.tabs.find((tab) => tab.id === id) as Extract<BenchTab, { kind: "web" }>);
    return id;
  };
  opens("http://localhost:5173/a");
  const other = opens("http://localhost:3000/");
  opens("http://localhost:5173/b");
  expect(shown()).toHaveLength(4);
  atWork.end();
  const last = opens("http://localhost:5173/c");
  expect(shown()).toEqual([theirs, other, last]);
  bench.end();
});
