import type { SessionEntry, SessionUpdate } from "@veynode/protocol";
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { Log } from "./log";
import { isWhereItWorked, whereIs } from "./named-files";

const root = realpathSync(mkdtempSync(join(tmpdir(), "named-files-")));
afterAll(() => rmSync(root, { recursive: true }));
const cwd = join(root, "chat");
const files = [
  "chat/src/rows.ts",
  "chat/package.json",
  "other/src/server/rfb.test.ts",
  "other/package.json",
  "far/b.ts",
];
for (const file of files) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), "");
}
for (const repository of ["chat", "other", "far"]) Bun.spawnSync(["git", "init", "-q", join(root, repository)]);

const logOf = (...commands: string[]): Log => {
  const log = new Log("/nowhere/events.jsonl");
  commands.forEach((command, i) => {
    const update = {
      sessionUpdate: "tool_call",
      toolCallId: `${i}`,
      title: "",
      rawInput: { command },
    } as SessionUpdate;
    log.add({ seq: i + 1, at: i, ...({ type: "update", update } satisfies SessionEntry) });
  });
  return log;
};

test("a file is found where the agent worked, also outside the chat's folder", async () => {
  const where = async (log: Log, name: string) => (await whereIs(log, cwd, name))?.slice(root.length + 1);
  const away = logOf(`cd ${root}/other && bun test`);
  expect(await where(away, "rfb.test.ts")).toBe("other/src/server/rfb.test.ts");
  expect(await where(away, "src/server/rfb.test.ts")).toBe("other/src/server/rfb.test.ts");
  expect(await where(away, "server/rfb.test.ts")).toBe("other/src/server/rfb.test.ts");
  expect(await where(logOf("cd ../other; ls"), "rfb.test.ts")).toBe("other/src/server/rfb.test.ts");
  // The chat's own come first, unless it was about the other one.
  expect(await where(away, "rows.ts")).toBe("chat/src/rows.ts");
  expect(await where(away, "package.json")).toBe("chat/package.json");
  expect(await where(logOf(`cat ${root}/other/package.json`), "package.json")).toBe("other/package.json");
  expect(await where(logOf(`cat ${root}/other/package.json`), "b/c.ts")).toBeUndefined();
  expect(await where(away, "b.ts")).toBeUndefined();
  expect(await where(logOf("ls"), "rfb.test.ts")).toBeUndefined();
});

test("a page may read what was named and is where the agent worked, and nothing else", () => {
  const log = logOf(`cat ${root}/other/package.json`);
  const may = (path: string, ...names: string[]) => isWhereItWorked(log, names, cwd, join(root, path));
  expect(may("other/src/server/rfb.test.ts", "rfb.test.ts")).toBe(true);
  expect(may("other/src/server/rfb.test.ts", "b.test.ts", "package.json")).toBe(false);
  expect(may("far/b.ts", "b.ts")).toBe(false);
});
