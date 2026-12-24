import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { findFiles, listFiles } from "./files";

let home: string;
let work: string;
beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "files-")));
  work = join(home, "work");
  mkdirSync(work);
});
afterEach(() => rmSync(home, { recursive: true }));

const write = (...paths: string[]) => {
  for (const path of paths) {
    mkdirSync(dirname(join(work, path)), { recursive: true });
    writeFileSync(join(work, path), "");
  }
};
const init = (folder: string) => Bun.spawnSync(["git", "init", "-q"], { cwd: folder });

test("folders are listed as they are, again only when something changed, and none outside", async () => {
  write("b.ts", "a10.ts", "a9.ts", "src/x.ts");
  mkdirSync(join(home, "other"));
  symlinkSync(join(home, "other"), join(work, "out"));
  const asked = ["", "src", "gone", "out", "..", "b.ts"];
  const first = await listFiles(work, asked)();
  expect(first?.folders).toEqual([
    {
      path: "",
      entries: [
        { name: "out", folder: true },
        { name: "src", folder: true },
        { name: "a9.ts" },
        { name: "a10.ts" },
        { name: "b.ts" },
      ],
    },
    { path: "src", entries: [{ name: "x.ts" }] },
  ]);
  expect(await listFiles(work, asked, first?.version)()).toBeNull();
  write("src/y.ts");
  expect((await listFiles(work, asked, first?.version)())?.folders[1]?.entries).toHaveLength(2);
});

test("what Git ignores is marked, in a large folder, beside a repository inside this one and behind a link", async () => {
  init(work);
  mkdirSync(join(work, "many"));
  for (let i = 0; i < 500; i++) writeFileSync(join(work, "many", `${i}.ts`), "");
  write("many/a.log", "many/in-git.log");
  write("dist/a.js", "packages/ui/b.ts", "node_modules/x/c.js", "inner/tmp/d.ts", "inner/e.ts", "a.log", "in-git.log");
  init(join(work, "inner"));
  writeFileSync(join(work, ".gitignore"), "dist\nnode_modules\n*.log\n");
  Bun.spawnSync(["git", "add", "-f", "in-git.log", "many/in-git.log"], { cwd: work });
  writeFileSync(join(work, "inner", ".gitignore"), "tmp\n");
  symlinkSync(join(work, "packages", "ui"), join(work, "node_modules", "ui"));
  const list = (...folders: string[]) => listFiles(work, folders)();
  const ignoredOf = (listing: Awaited<ReturnType<typeof list>>) =>
    listing?.folders.map(({ entries }) => entries.filter((one) => one.ignored).map(({ name }) => name));
  const listing = await list("", "inner", "node_modules/ui");
  expect(ignoredOf(listing)).toEqual([["dist", "node_modules", "a.log"], ["tmp"], []]);
  expect(listing?.folders[0]?.entries.some(({ name }) => name === ".git")).toBeFalse();
  // Of so many Git is asked in another way.
  expect(ignoredOf(await list("many"))).toEqual([["a.log"]]);
});

test("files are found by the words of their path, those of a name first", async () => {
  write("bench/list.ts", "list/a.ts", "src/file-list.ts", "src/list.ts", "node_modules/list.ts", "Über.md");
  const found = ["src/list.ts", "bench/list.ts", "src/file-list.ts", "list/a.ts"];
  expect(await findFiles(work, "LIST")).toEqual({ paths: found, more: false });
  expect((await findFiles(work, "list bench")).paths).toEqual(["bench/list.ts"]);
  expect((await findFiles(work, "u\u0308ber")).paths).toHaveLength(1);
  // With Git it says which files there are: not the ignored ones, nor one that was deleted.
  init(work);
  writeFileSync(join(work, ".gitignore"), "node_modules\nbench\n");
  Bun.spawnSync(["git", "add", "src"], { cwd: work });
  rmSync(join(work, "src", "file-list.ts"));
  expect((await findFiles(work, "list")).paths).toEqual(["src/list.ts", "list/a.ts"]);
});
