import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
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
  const catching = catchPages(process.env, resolve);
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

test.skipIf(isWindows)("the system's own is not led back to ours, as it would be without a desktop", async () => {
  const folder = mkdtempSync(join(tmpdir(), "veynode-page-"));
  const before = process.env.PATH;
  writeFileSync(join(folder, "xdg-open"), `#!/bin/sh\necho "browser: $BROWSER." > '${folder}/said'\n`, {
    mode: 0o755,
  });
  process.env.PATH = [folder, before].join(delimiter);
  const open = async (BROWSER: string | undefined) => {
    const catching = catchPages({ PATH: process.env.PATH, BROWSER }, () => {});
    const env: Record<string, string | undefined> = { ...process.env, ...catching.env };
    const ours = join(env.PATH!.split(delimiter)[0]!, "xdg-open");
    await answerOf(["/bin/sh", "-c", 'exec "$BROWSER" https://example.com'], { ...env, BROWSER: ours });
    catching.stop();
    return readFileSync(join(folder, "said"), "utf8");
  };
  try {
    expect(await open(undefined)).toBe("browser: .\n");
    expect(await open("firefox")).toBe("browser: firefox.\n");
    // Only the person's own is there.
    renameSync(join(folder, "xdg-open"), join(folder, "mine"));
    rmSync(join(folder, "said"));
    process.env.PATH = folder;
    expect(await open(join(folder, "mine"))).toBe(`browser: ${folder}/mine.\n`);
  } finally {
    process.env.PATH = before;
    rmSync(folder, { recursive: true });
  }
});
