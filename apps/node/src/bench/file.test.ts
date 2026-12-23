import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { isInside, readFile } from "./file";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "file-"));
  mkdirSync(join(home, "work"));
});
afterEach(() => rmSync(home, { recursive: true }));

test("a file is told once per version, and again when it changed or went", async () => {
  const path = join(home, "a.ts");
  expect(await readFile(path)).toEqual({ kind: "missing", version: "missing" });
  writeFileSync(path, "one");
  const first = await readFile(path);
  expect(first).toMatchObject({ kind: "text", text: "one", cut: false });
  const { version } = first as { version: string };
  expect(await readFile(path, version)).toBeNull();
  writeFileSync(path, "three");
  expect(await readFile(path, version)).toMatchObject({ text: "three" });
  rmSync(path);
  expect(await readFile(path, version)).toEqual({ kind: "missing", version: "missing" });
});

test("a long text is cut between two characters, and what is no text is not sent", async () => {
  const path = join(home, "long.txt");
  // The limit is in the middle of a character of three bytes.
  writeFileSync(path, "文".repeat(400_000));
  expect(await readFile(path)).toMatchObject({ text: "文".repeat(Math.floor((1024 * 1024) / 3)), cut: true });
  writeFileSync(path, new Uint8Array([80, 75, 0, 4]));
  expect(await readFile(path)).toMatchObject({ kind: "other", why: "format" });
  await expect(readFile(home)).rejects.toThrow("not a file");
});

test("a link out of the folder does not lead into it", async () => {
  const work = join(home, "work");
  writeFileSync(join(home, "secret"), "");
  symlinkSync(join(home, "secret"), join(work, "link"));
  symlinkSync(work, join(home, "same"));
  expect(await isInside(join(work, "new", "a.ts"), work)).toBeTrue();
  expect(await isInside(join(home, "same", "a.ts"), work)).toBeTrue();
  expect(await isInside(join(work, "..a.ts"), work)).toBeTrue();
  for (const path of [join(work, "link"), join(home, "secret"), join(home, "work-2", "a.ts"), work])
    expect(await isInside(path, work)).toBeFalse();
});
