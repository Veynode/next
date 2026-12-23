import type { FileContent, Size } from "@veynode/protocol";
import { realpath, stat } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, relative, sep } from "node:path";

import { shownOf } from "./picture-copy";

/** Of a longer text a page gets the beginning. */
const MOST_TEXT = 1024 * 1024;
export const MOST_PICTURE = 16 * 1024 * 1024;

/** The version of a file that is not there. */
const MISSING = "missing";

/** The pictures every browser draws. */
const PICTURES: Record<string, string> = {
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

/** What is in a file now. Null: it is still the `known` version. `within`: of a picture a copy will do (`shownOf`). */
export async function readFile(path: string, known?: string, within?: Size): Promise<FileContent | null> {
  const about = await stat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return undefined;
    throw error;
  });
  if (!about) return known === MISSING ? null : { kind: "missing", version: MISSING };
  // A pipe or a device would be read without end.
  if (!about.isFile()) throw new Error("This is not a file");
  const { size, mtimeMs, ino } = about;
  const version = [mtimeMs, size, ino].join("-");
  if (version === known) return null;
  const file = Bun.file(path);
  const mimeType = PICTURES[extname(path).toLowerCase()];
  if (mimeType !== undefined) {
    if (size > MOST_PICTURE) return { kind: "other", version, why: "size" };
    const read = async () => Buffer.from(await file.bytes());
    const picture = within
      ? await fewAtOnce(async () => shownOf(mimeType, await read(), within))
      : { mimeType, bytes: await read() };
    if (typeof picture === "string") return { kind: "other", version, why: picture };
    const { bytes: data, ...rest } = picture;
    return { kind: "picture", version, ...rest, data: data.toString("base64") };
  }
  const bytes = await file.slice(0, MOST_TEXT).bytes();
  if (bytes.includes(0)) return { kind: "other", version, why: "format" };
  const cut = size > MOST_TEXT;
  // A character that the cut goes through is left out.
  return { kind: "text", version, text: new TextDecoder().decode(bytes, { stream: cut }), cut };
}

/**
 * A page asks for all pictures of an answer together, and each is in memory whole. Two: the one that is only in the cloud
 * so far does not keep the others waiting.
 */
async function fewAtOnce<T>(work: () => Promise<T>): Promise<T> {
  if (free > 0) free--;
  else await new Promise<void>((begin) => waiting.push(begin));
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else free++;
  }
}
let free = 2;
const waiting: (() => void)[] = [];

/** Whether a path leads to something in a folder, wherever the links on the way go. */
export async function isInside(path: string, folder: string): Promise<boolean> {
  const way = relative(await realPath(folder), await realPath(path));
  return way !== "" && way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}

/** Without links, also where the last part of the way is not there. */
export async function realPath(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : join(await realPath(parent), basename(path));
  }
}
