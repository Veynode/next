import { expect, test } from "bun:test";

import type { Bench } from "./session";
import { leaveOutIcons, putInIcons, type ToldIcons } from "./told-icons";

test("each icon goes once until it is another one, and the page has all of them each time", () => {
  const [node, page]: ToldIcons[] = [new Map(), new Map()];
  const icons = { a: "data:a", b: "data:b", other: "data:other" };
  const bench = (...pngs: (string | undefined)[]): Bench => ({
    canReopen: false,
    tabs: pngs.map((png, i) => ({ id: `web-${i}`, kind: "web", url: "", ...(png && { icon: { png, ink: "dark" } }) })),
  });
  const tell = (now: Bench) => {
    const told = leaveOutIcons(now, node);
    expect(putInIcons(told, page)).toEqual(now);
    return Object.values(icons).filter((png) => JSON.stringify(told).includes(png));
  };
  expect(tell(bench(icons.a, icons.b))).toEqual([icons.a, icons.b]);
  expect(tell(bench(icons.a, icons.b))).toEqual([]);
  expect(tell(bench(undefined, icons.other))).toEqual([icons.other]);
  // It comes back, or was another one in between.
  expect(tell(bench(icons.a, icons.b))).toEqual([icons.b]);
});
