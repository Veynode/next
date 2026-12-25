import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { erase, whatIsKept } from "./erase";

let root: string;
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), "veynode-erase-"))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

const fill = (home: string) => {
  for (const folder of ["sessions/a", "sessions/b", "folders/a", "folders/b"])
    mkdirSync(join(home, folder), { recursive: true });
  writeFileSync(join(home, "folders/a/made.txt"), "by an agent");
  writeFileSync(join(home, "account.json"), "{}");
};

test("before all is deleted it says what an agent made that is nowhere else, and the accounts of a gateway", () => {
  const home = join(root, "node");
  expect(whatIsKept(home).join()).toStartWith("0 chats");
  fill(home);
  const said = whatIsKept(home).join("\n");
  expect(said).toContain("2 chats,");
  expect(said).toContain("in 1 chat without a folder");
  expect(said).not.toContain("gateway");
  mkdirSync(join(home, "gateway"));
  expect(whatIsKept(home).join()).toContain("gateway");
});

test("all of this node's data goes, and nothing beside it or that it only links to", async () => {
  const [home, project] = [join(root, "node"), join(root, "project")];
  fill(home);
  mkdirSync(project);
  writeFileSync(join(project, "mine.txt"), "mine");
  symlinkSync(project, join(home, "folders/b/project"), "junction");
  await erase(home);
  expect(readdirSync(root)).toEqual(["project"]);
  expect(existsSync(join(project, "mine.txt"))).toBe(true);
  // Nothing is there any more.
  await erase(home);
});

test("where the folder is a link, what it leads to goes too", async () => {
  fill(join(root, "elsewhere"));
  symlinkSync(join(root, "elsewhere"), join(root, "node"), "junction");
  await erase(join(root, "node"));
  expect(readdirSync(root)).toEqual([]);
});
