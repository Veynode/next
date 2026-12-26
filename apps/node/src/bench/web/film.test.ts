import { expect, test } from "bun:test";

import type { BrowserEvent } from "./cdp";
import { cut, Film } from "./film";
import type { Look } from "./look";

const size = { width: 1000, height: 500 };
const picture = (data: string, at: number) => ({ data, at, ...size });

test("while the agent thinks the film does not go on, also when a cursor blinks", () => {
  const blinking = Array.from({ length: 20 }, (_, index) => picture(index % 2 ? "on" : "off", 1500 + index * 500));
  const { shots, end } = cut([picture("first", 1000), ...blinking, picture("last", 60_000)], []);
  expect(shots.map(({ data }) => data).filter((data) => data !== undefined)).toEqual([
    ...["first", "off", "on", "off", "last"],
  ]);
  expect(end).toBeWithin(3600, 3800);
});

test("the hand is on its way as long as it was, and the press opens a ring", () => {
  const hand = { by: "mouse" as const, y: 250 };
  const { shots } = cut(
    [picture("page", 0)],
    [
      { ...hand, x: 0, isDown: false, ms: 0, at: 100 },
      { ...hand, x: 500, isDown: false, ms: 400, at: 200 },
      { ...hand, x: 500, isDown: true, ms: 0, at: 600 },
      { ...hand, x: 500, isDown: false, ms: 0, at: 700 },
    ],
  );
  const near = (time: number) => shots.findLast(({ at }) => at <= time)?.hand;
  expect(near(50)).toBeUndefined();
  expect(near(400)!.x).toBeWithin(0.2, 0.3);
  expect(near(590)).toMatchObject({ y: 0.5, isDown: false });
  expect(near(650)).toMatchObject({ x: 0.5, isDown: true, ring: { x: 0.5, y: 0.5 } });
  expect(near(1200)!.ring).toBeUndefined();
});

test("sizes on the way to another are not in it, and it is as large as the page is for most of it", () => {
  const wide = (data: string, at: number, width: number) => ({ data, at, width, height: 500 });
  const dragged = [900, 850, 800, 750].map((width, index) => wide(`${width}`, 1000 + index * 100, width));
  const { shots, like } = cut([wide("before", 0, 1000), ...dragged, wide("after", 1400, 700)], []);
  expect(shots.flatMap(({ data }) => data ?? [])).toEqual(["before", "after"]);
  expect(like).toBe("after");
});

test("nothing is in it that the agent may not see", async () => {
  let isFree = true;
  const mays: ((isAllowed: boolean) => void)[] = [];
  const look = { begin: () => Promise.resolve(), hear: () => {}, ask: () => Promise.resolve({}) } as unknown as Look;
  const may = () => new Promise<boolean>((resolve) => mays.push(resolve));
  const film = new Film(look, { isFree: () => isFree, may }, () => {});
  const hear = (method: string, params: BrowserEvent["params"] = {}) =>
    film.hear({ method, params, sessionId: undefined });
  let time = 0;
  const frame = (data: string) => {
    const metadata = { timestamp: (time += 0.1), deviceWidth: 1000, deviceHeight: 500 };
    hear("Page.screencastFrame", { data, sessionId: 1, metadata });
  };
  const answer = async (isAllowed: boolean) => {
    mays.at(-1)!(isAllowed);
    for (let turns = 0; turns < 10; turns++) await Promise.resolve();
  };
  const begun = film.begin("http://localhost/");
  frame("ours");
  await answer(true);
  await begun;
  // Another site in a frame: its picture is there before anybody knows whose it is.
  hear("Page.frameDetached");
  frame("theirs");
  await answer(false);
  frame("theirs too");
  // It becomes a third one while the question is answered for the second.
  hear("Page.frameNavigated");
  await answer(true);
  expect(mays).toHaveLength(4);
  await answer(false);
  frame("ours again");
  await answer(true);
  isFree = false;
  frame("a password");
  isFree = true;
  frame("the end");
  const { shots } = await film.end();
  expect(shots.flatMap(({ data }) => data ?? [])).toEqual(["ours", "ours again", "the end"]);
});

test("it begins in the size that the page has when something is done in it", async () => {
  const look = { begin: () => Promise.resolve(), hear: () => {}, ask: () => Promise.resolve({}) } as unknown as Look;
  const film = new Film(look, { isFree: () => true, may: () => Promise.resolve(true) }, () => {});
  const frame = async (data: string, deviceWidth: number, after: number) => {
    const metadata = { timestamp: (Date.now() + after) / 1000, deviceWidth, deviceHeight: 500 };
    film.hear({ method: "Page.screencastFrame", params: { data, sessionId: 1, metadata }, sessionId: undefined });
    for (let turns = 0; turns < 10; turns++) await Promise.resolve();
  };
  const begun = film.begin("http://localhost/");
  await frame("wide", 1000, -200);
  await begun;
  await frame("beside the talk", 600, -100);
  film.point({ x: 1, y: 1, by: "mouse", isDown: false, ms: 0 });
  await frame("made larger", 800, 100);
  film.point({ x: 2, y: 1, by: "mouse", isDown: false, ms: 0 });
  const { shots } = await film.end();
  expect(shots.flatMap(({ data }) => data ?? [])).toEqual(["beside the talk", "made larger"]);
});
