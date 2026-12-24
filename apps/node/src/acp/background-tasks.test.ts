import { expect, test } from "bun:test";

import { BackgroundTasks } from "./background-tasks";

const task = (id: string) => ({ id, title: id, kind: "command" as const, canStop: true, startedAt: 1 });
const left = ({ ended }: BackgroundTasks) => ended.map(({ id, how }) => `${id} ${how}`);

test("what is over stays until the person's next words, and what failed until they have looked at it", () => {
  const background = new BackgroundTasks();
  background.set(["runs", "ends", "breaks", "goes"].map(task), 1);
  background.ends("ends", "completed");
  background.set(["runs", "breaks", "goes"].map(task), 2);
  background.ends("breaks", "failed");
  background.ends("nobody", "failed");
  background.set([task("runs")], 3);
  expect(left(background)).toEqual(["ends completed", "breaks failed", "goes stopped"]);
  expect(background.ended[0]).toMatchObject({ endedAt: 2, canStop: false });
  expect(background.goOn()).toBe(true);
  expect(left(background)).toEqual(["breaks failed"]);
  expect(background.goOn()).toBe(false);
  expect(background.see()).toBe(true);
  expect(background.see()).toBe(false);
  expect(left(background)).toEqual(["breaks failed"]);
  expect(background.goOn()).toBe(true);
  expect(background.running).toHaveLength(1);
});

test("one that is taken up again is not over", () => {
  const background = new BackgroundTasks();
  background.set([task("agent")], 1);
  background.set([], 2);
  background.set([task("agent")], 3);
  expect(background.ended).toEqual([]);
});
