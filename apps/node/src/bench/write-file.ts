import type { WrittenFile } from "@veynode/protocol";
import { randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import { chmod, chown, constants, copyFile, lstat, open, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";

import { MISSING, MOST_TEXT, readFile, realPath, versionOf } from "./file";
import { BOM, isWritable, writtenAs } from "./text-form";

/** What is being written, by path: of two that save at once the second finds what the first has written. */
const writing = new Map<string, Promise<unknown>>();

/**
 * Puts a text, with `\n` between its lines, in the place of the `version` of a file that somebody has read, or tells
 * what is there now if that is another one. A link stays one, and the file keeps its mode, its owner and how its lines
 * end. It is whole at any time: the new one is written beside it and then takes its place.
 */
export async function writeFile(path: string, text: string, version: string): Promise<WrittenFile> {
  const at = await realPath(path);
  const turn = (writing.get(at) ?? Promise.resolve()).then(() => write(at, text, version));
  const settled = turn.catch(() => undefined);
  writing.set(at, settled);
  try {
    return await turn;
  } finally {
    if (writing.get(at) === settled) writing.delete(at);
  }
}

async function write(at: string, text: string, version: string): Promise<WrittenFile> {
  const before = await aboutOf(at);
  if (before && !before.isFile()) throw new Error("This is not a file");
  const changed = async (): Promise<WrittenFile> => ({ kind: "changed", now: (await readFile(at))! });
  if (versionIn(before) !== version) return changed();
  let bytes = Buffer.from(text);
  if (before) {
    if (!(await isWritable(at))) throw new Error("This file is read-only");
    const as = before.size <= MOST_TEXT ? writtenAs(await Bun.file(at).bytes()) : undefined;
    if (!as) throw new Error("This file cannot be changed here");
    bytes = Buffer.from((as.bom ? BOM : "") + (as.ending === "\n" ? text : text.replaceAll("\n", as.ending)));
  }
  // All of it is to be shown again.
  if (bytes.length > MOST_TEXT) throw new Error("Only files up to 1 MB can be saved here");
  const beside = join(dirname(at), `.veynode-${randomUUID().slice(0, 8)}.tmp`);
  try {
    // A copy has what else the system keeps with a file, such as its tags on a Mac.
    if (before) await copyFile(at, beside, constants.COPYFILE_EXCL);
    const file = await open(beside, before ? "r+" : "wx");
    try {
      await file.truncate();
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
    if (before) await keepOwner(beside, before);
    const now = await stat(beside);
    // Whoever wrote in the meantime, such as an agent, is not written over.
    if (versionIn(await aboutOf(at)) !== version) return await changed();
    await rename(beside, at);
    return { kind: "saved", version: versionOf(now), bytes: bytes.length };
  } finally {
    await rm(beside, { force: true });
  }
}

/** Of the file itself: a link that leads nowhere is not taken for a place that is free. */
const aboutOf = (at: string): Promise<Stats | undefined> =>
  lstat(at).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });

const versionIn = (about: Stats | undefined) => (about ? versionOf(about) : MISSING);

async function keepOwner(path: string, { uid, gid, mode }: Stats): Promise<void> {
  const own = await stat(path);
  if (own.uid !== uid || own.gid !== gid)
    await chown(path, uid, gid).catch(() => {
      throw new Error("This file belongs to somebody else");
    });
  await chmod(path, mode & 0o7777);
}
