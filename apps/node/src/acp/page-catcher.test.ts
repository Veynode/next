import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import { answerOf, isWindows } from "../programs";
import { catchPages } from "./page-catcher";

test.skipIf(isWindows)("a page that a program opens is heard of, and still opens", async () => {
  const folder = mkdtempSync(join(tmpdir(), "veynode-page-"));
  const opened = join(folder, "opened");
  const before = process.env.PATH;
  // In place of the system's.
  for (const name of ["open", "xdg-open"])
    writeFileSync(join(folder, name), `#!/bin/sh\nprintf '%s ' "$@" > '${opened}'\n`, { mode: 0o755 });
  process.env.PATH = [folder, before].join(delimiter);
  const { promise, resolve } = Promise.withResolvers<string>();
  const catching = catchPages(process.env.PATH, resolve);
  try {
    const page = "https://example.com/login?code=a&b='c'";
    await answerOf(["/bin/sh", "-c", 'open -a Browser "$1"', "sh", page], { ...process.env, ...catching.env });
    expect(await promise).toBe(page);
    expect(existsSync(opened) && readFileSync(opened, "utf8")).toBe(`-a Browser ${page} `);
  } finally {
    catching.stop();
    process.env.PATH = before;
    rmSync(folder, { recursive: true });
  }
});
