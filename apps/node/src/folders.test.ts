import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createFolder, listFolders } from "./folders";

test("folders are there in their order, also those that are linked to", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "veynode-folders-")));
  for (const name of ["v10", "v2", ".hidden", "elsewhere/inside"]) mkdirSync(join(home, name), { recursive: true });
  writeFileSync(join(home, "file"), "");
  symlinkSync("elsewhere/inside", join(home, "link"));
  symlinkSync("file", join(home, "to-a-file"));
  symlinkSync("nothing", join(home, "to-nothing"));
  const { folders } = await listFolders(home);
  expect(folders).toEqual([
    { name: "elsewhere", path: join(home, "elsewhere") },
    { name: "link", path: join(home, "elsewhere/inside") },
    { name: "v2", path: join(home, "v2") },
    { name: "v10", path: join(home, "v10") },
  ]);
});

test("a new folder is made where it was asked for, and nowhere else", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "veynode-folders-")));
  expect(await createFolder(home, "new one")).toEqual({ path: join(home, "new one"), parent: home, folders: [] });
  await expect(createFolder(home, "new one")).rejects.toThrow("already");
  await expect(createFolder(join(home, "gone"), "inside")).rejects.toThrow("gone");
  for (const name of ["..", ".", "../out", "a/b", "/tmp"])
    await expect(createFolder(home, name)).rejects.toThrow("cannot have this name");
  expect((await listFolders(home)).folders.map((folder) => folder.name)).toEqual(["new one"]);
});
