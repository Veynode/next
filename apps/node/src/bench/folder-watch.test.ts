import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { watchFolders } from "./folder-watch";

let home: string;
beforeEach(() => (home = realpathSync(mkdtempSync(join(tmpdir(), "watch-")))));
afterEach(() => rmSync(home, { recursive: true }));

test("a folder that took the place of another is watched itself, and who heard the other is told", () => {
  const folder = join(home, "a");
  mkdirSync(folder);
  let failed = 0;
  const heard = { changed: () => {}, failed: () => void failed++ };
  const first = watchFolders({ folders: [home, folder] }, heard);
  const same = watchFolders({ folders: [folder] }, heard);
  expect(failed).toBe(0);
  renameSync(folder, join(home, "b"));
  expect(watchFolders({ folders: [folder] }, heard)).toBeUndefined();
  mkdirSync(folder);
  const other = watchFolders({ folders: [folder] }, { changed: () => {}, failed: () => {} });
  expect(other).toBeFunction();
  expect(failed).toBe(2);
  for (const end of [first, same, other]) end?.();
});

test("only what is called so is told, nothing after the end, and a folder that changes without end is given up", async () => {
  const told: string[] = [];
  const { promise, resolve } = Promise.withResolvers<void>();
  const listen = (name: string, names?: string[]) =>
    watchFolders(
      { folders: [home], ...(names && { names }) },
      { changed: () => told.push(name), failed: () => (name === "all" ? resolve() : undefined) },
    );
  listen("ended")?.();
  const ends = [listen("other", ["other"]), listen("named", ["\u00C9.txt"]), listen("all")];
  const writing = setInterval(() => writeFileSync(join(home, "e\u0301.txt"), String(Math.random())), 1);
  await promise;
  clearInterval(writing);
  for (const end of ends) end?.();
  expect([...new Set(told)].sort()).toEqual(["all", "named"]);
});
