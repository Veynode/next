import { mkdirSync, rmSync } from "node:fs";
import { rename, rm } from "node:fs/promises";

/**
 * Windows moves and removes nothing that a program has open, and what has just ended, or the virus scanner, holds a file
 * a moment longer. Everywhere else this only happens for a reason that stays.
 */
const mayPass = (error: unknown, windows: boolean): boolean =>
  windows && /^(EBUSY|EPERM|EACCES|ENOTEMPTY)$/.test((error as { code?: string }).code ?? "");

const HELD_MS = 5_000;
const LOOK_MS = 100;
/** Nothing else goes on meanwhile. */
const HELD_SYNC_MS = 500;
const LOOK_SYNC_MS = 20;

/** Does it once nobody holds it any more, or throws why not. */
export async function onceFree<T>(act: () => Promise<T>, windows = process.platform === "win32"): Promise<T> {
  for (const until = Date.now() + HELD_MS; ; await Bun.sleep(LOOK_MS))
    try {
      return await act();
    } catch (error) {
      if (!mayPass(error, windows) || Date.now() > until) throw error;
    }
}

/** For a file, where whoever writes it cannot wait. */
export function onceFreeSync<T>(act: () => T, windows = process.platform === "win32"): T {
  // Not Bun's: the window runs on Electron.
  const sleep = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, LOOK_SYNC_MS);
  for (const until = Date.now() + HELD_SYNC_MS; ; sleep())
    try {
      return act();
    } catch (error) {
      if (!mayPass(error, windows) || Date.now() > until) throw error;
    }
}

export const removeFolder = (path: string): Promise<void> => onceFree(() => rm(path, { recursive: true, force: true }));

/** For what is only in the way: what still runs in it keeps it, and it goes another time. */
export function tidyAway(path: string, windows = process.platform === "win32"): void {
  try {
    onceFreeSync(() => rmSync(path, { recursive: true, force: true }), windows);
  } catch (error) {
    if (!mayPass(error, windows)) throw error;
    console.warn(`${path} is still there: ${(error as Error).message}`);
  }
}

const moveFolder = (from: string, to: string): Promise<void> => onceFree(() => rename(from, to));

/** Puts all of it at `folder`, or nothing. */
export async function whole<T>(folder: string, fill: (at: string) => Promise<T>): Promise<T> {
  const at = `${folder}.new-${crypto.randomUUID()}`;
  mkdirSync(at, { recursive: true });
  try {
    const made = await fill(at);
    await removeFolder(folder);
    await moveFolder(at, folder);
    return made;
  } finally {
    tidyAway(at);
  }
}
