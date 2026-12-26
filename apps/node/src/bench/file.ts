import { type FileContent, mediaType, type Size } from "@veynode/protocol";
import type { Stats } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, relative, sep } from "node:path";

import { shownOf } from "./picture-copy";
import { canEdit } from "./text-form";

/** Of a longer text a page gets the beginning. */
export const MOST_TEXT = 1024 * 1024;
export const MOST_PICTURE = 16 * 1024 * 1024;
/** A page has all of it in memory, a phone's too. */
const MOST_MEDIA = 64 * 1024 * 1024;
/** So much of one goes at once. */
const PART = 1024 * 1024;

/** The version of a file that is not there. */
export const MISSING = "missing";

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

export const versionOf = ({ mtimeMs, size, ino }: Stats) => [mtimeMs, size, ino].join("-");

/** What is in a file now. Null: it is still the `known` version. `within`: of a picture a copy will do (`shownOf`). */
export async function readFile(path: string, known?: string, within?: Size): Promise<FileContent | null> {
  const about = await stat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return undefined;
    throw error;
  });
  if (!about) return known === MISSING ? null : { kind: "missing", version: MISSING };
  // A pipe or a device would be read without end.
  if (!about.isFile()) throw new Error("This is not a file");
  const { size } = about;
  const version = versionOf(about);
  if (version === known) return null;
  const file = Bun.file(path);
  const other = (why: "format" | "size") => ({
    kind: "other" as const,
    version,
    why,
    bytes: size,
    mimeType: file.type,
  });
  const mimeType = PICTURES[extname(path).toLowerCase()];
  if (mimeType !== undefined) {
    if (size > MOST_PICTURE) return other("size");
    const read = async () => Buffer.from(await file.bytes());
    const picture = within
      ? await fewAtOnce(async () => shownOf(mimeType, await read(), within))
      : { mimeType, bytes: await read() };
    if (typeof picture === "string") return other(picture);
    const { bytes: data, ...rest } = picture;
    const edit = !within && mimeType === PICTURES[".svg"] && (await canEdit(path, data)) ? { edit: true as const } : {};
    return { kind: "picture", version, ...rest, data: data.toString("base64"), ...edit };
  }
  const played = mediaType(path);
  if (played !== undefined && size > 0)
    return size > MOST_MEDIA ? other("size") : { kind: "media", version, mimeType: played, bytes: size };
  const bytes = await file.slice(0, MOST_TEXT).bytes();
  if (bytes.includes(0)) return other("format");
  const cut = size > MOST_TEXT;
  // A character that the cut goes through is left out.
  const text = new TextDecoder().decode(bytes, { stream: cut });
  const edit = !cut && (await canEdit(path, bytes)) ? { edit: true as const } : {};
  return { kind: "text", version, text, cut, bytes: size, ...edit };
}

/** Whether a file is that version with nothing but more at its end, as far as its size and its place on the disk tell. */
function hasGrown({ size, ino }: Stats, version: string): boolean {
  const [was, at] = version.split("-").slice(-2);
  return at === String(ino) && size >= Number(was);
}

/** The next part of a file that is still this version. `grown`: or that was written on since, of which it is what was there. */
export async function readPart(path: string, version: string, from: number, grown = false): Promise<Uint8Array> {
  const about = await stat(path).catch(() => undefined);
  if (!about?.isFile() || (versionOf(about) !== version && !(grown && hasGrown(about, version))))
    throw new Error("This file has changed");
  const end = Number(version.split("-").at(-2));
  return Bun.file(path)
    .slice(from, Math.min(from + PART, end))
    .bytes();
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
