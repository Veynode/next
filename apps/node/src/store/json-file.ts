import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname } from "node:path";

import { onceFreeSync } from "./held";

/**
 * What a file of Veynode's says, or undefined when there is none. One that cannot be read, as after a change by hand
 * or by another account, is put aside under another name: the next `replaceFile` would lose all that is in it.
 */
export function readJson<T>(file: string): T | undefined {
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch (error) {
    const aside = `${file}.broken-${Date.now()}`;
    renameSync(file, aside);
    console.warn(`${file} cannot be read and is now called ${basename(aside)}:`, error);
    return undefined;
  }
}

/** Only the person's account reads it: these files have keys in them. */
export function replaceFile(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  // Written beside it first, so that a crash leaves the old one or the new one.
  const next = openSync(`${file}.new`, "w", 0o600);
  try {
    writeFileSync(next, text);
    fsyncSync(next);
  } finally {
    closeSync(next);
  }
  // Whoever reads it at this moment holds it.
  onceFreeSync(() => renameSync(`${file}.new`, file));
}
