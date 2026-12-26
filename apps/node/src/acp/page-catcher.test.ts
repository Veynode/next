import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import { answerOf, isWindows } from "../programs";
import { catchPages } from "./page-catcher";

/**
 * What the opener wrote into this file, once it has. On Linux it is started by `setsid`, which does not wait for it when it
 * begins a new process.
 */
async function written(file: string): Promise<string> {
  while (!existsSync(file) || readFileSync(file, "utf8") === "") await Bun.sleep(5);
  const text = readFileSync(file, "utf8");
  rmSync(file);
  return text;
}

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
    expect(await written(opened)).toBe(`-a Browser ${page} `);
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
    return await written(join(folder, "said"));
  };
  try {
    expect(await open(undefined)).toBe("browser: .\n");
    expect(await open("firefox")).toBe("browser: firefox.\n");
    // Only the person's own is there.
    renameSync(join(folder, "xdg-open"), join(folder, "mine"));
    process.env.PATH = folder;
    expect(await open(join(folder, "mine"))).toBe(`browser: ${folder}/mine.\n`);
  } finally {
    process.env.PATH = before;
    rmSync(folder, { recursive: true });
  }
});
