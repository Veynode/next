import { afterEach, expect, jest, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { codeOf, ended, keepPrivate, ofWindows } from "./programs";

afterEach(() => {
  jest.useRealTimers();
});

test("a program that was told to end is killed when it takes too long, and is not waited for if Bun misses its end", async () => {
  jest.useFakeTimers();
  const kill = jest.fn();
  let isOver = false;
  void ended({ exited: new Promise(() => {}), kill, pid: 1 }, 3000).then(() => (isOver = true));
  jest.advanceTimersByTime(2999);
  expect(kill).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(kill).toHaveBeenCalledWith("SIGKILL");
  jest.advanceTimersByTime(1000);
  await Promise.resolve();
  expect(isOver).toBe(true);
});

test("a program that ends in time is not killed", async () => {
  jest.useFakeTimers();
  const kill = jest.fn();
  await ended({ exited: Promise.resolve(0), kill, pid: 1 }, 3000);
  jest.advanceTimersByTime(5000);
  expect(kill).not.toHaveBeenCalled();
});

test("how a program ended is not waited for without an end if Bun misses it", async () => {
  jest.useFakeTimers();
  expect(await codeOf({ exited: Promise.resolve(3) })).toBe(3);
  const missed = codeOf({ exited: new Promise(() => {}) });
  jest.advanceTimersByTime(1000);
  expect(await missed).toBeUndefined();
});

test.skipIf(process.platform !== "win32")(
  "others who may read a folder on Windows cannot read what is kept private",
  () => {
    const folder = mkdtempSync(join(tmpdir(), "veynode-private-"));
    const icacls = (...args: string[]) => Bun.spawnSync([ofWindows("icacls.exe"), ...args]).stdout.toString();
    const allowed = () => {
      const file = join(folder, crypto.randomUUID());
      writeFileSync(file, "");
      return icacls(file).match(/:\(/g)?.length;
    };
    try {
      // Everyone, whatever they are called there.
      icacls(folder, "/grant", "*S-1-1-0:(OI)(CI)R");
      expect(allowed()).toBeGreaterThan(2);
      // And a file that is closed to the person too.
      const closed = join(folder, "closed");
      writeFileSync(closed, "");
      icacls(closed, "/inheritance:r");
      expect(() => readFileSync(closed)).toThrow();
      keepPrivate(folder);
      expect(allowed()).toBe(2);
      expect(readFileSync(closed, "utf8")).toBe("");
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  },
);
