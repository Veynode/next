import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { listFolders } from "./folders";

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
