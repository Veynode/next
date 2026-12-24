import { dlopen } from "bun:ffi";

import type { Folder } from "@veynode/protocol";
import { existsSync } from "node:fs";
import { mkdir, readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

import { isWindows, ofWindows, plainPath } from "./programs";

/** Over the disks of Windows, which have nothing in common. No folder is there. */
const DISKS = "/";

let kernel: ReturnType<typeof openKernel> | undefined;
const openKernel = () => dlopen(ofWindows("kernel32.dll"), { GetFileAttributesW: { args: ["ptr"], returns: "u32" } });

const { compare } = new Intl.Collator("en", { numeric: true });

/** The folders in a folder, by name, without the hidden ones. One that is only linked to is where it really is. */
export async function listFolders(path: string = homedir()): Promise<Folder> {
  if (isWindows && path === DISKS) return { path: DISKS, parent: null, folders: disks() };
  const here = resolve(path);
  const entries = await readdir(here, { withFileTypes: true });
  const parent = dirname(here);
  const isHidden = isWindows ? hiddenOnWindows() : (path: string) => basename(path).startsWith(".");
  const folders = await Promise.all(
    entries.map(async (entry) => {
      const path = join(here, entry.name);
      if (isHidden(path)) return [];
      if (entry.isDirectory()) return [{ name: entry.name, path: plainPath(path) }];
      // A program says of itself that it runs there, and not at the link.
      const to = entry.isSymbolicLink() && (await realpath(path).catch(() => undefined));
      const isFolder = to && (await stat(to).catch(() => undefined))?.isDirectory();
      return isFolder ? [{ name: entry.name, path: plainPath(to) }] : [];
    }),
  );
  return {
    path: plainPath(here),
    parent: parent !== here ? plainPath(parent) : isWindows ? DISKS : null,
    folders: folders.flat().toSorted((a, b) => compare(a.name, b.name)),
  };
}

/** Why the system made no folder, for the person. */
const REFUSED: Record<string, string> = {
  EEXIST: "There is already something with this name",
  EACCES: "You may not make a folder here",
  EPERM: "You may not make a folder here",
  EROFS: "You may not make a folder here",
  ENOENT: "The folder it was to be in is gone",
  ENAMETOOLONG: "This name is too long",
};

/** Makes a folder in a folder, and never one elsewhere: `name` is a name and not a way. */
export async function createFolder(path: string, name: string): Promise<Folder> {
  if (/[/\\\0]/.test(name) || name === "." || name === "..") throw new Error("A folder cannot have this name");
  const made = join(resolve(path), name);
  try {
    await mkdir(made);
  } catch (error) {
    const { code = "" } = error as NodeJS.ErrnoException;
    throw new Error(REFUSED[code] ?? "The folder could not be made", { cause: error });
  }
  return listFolders(made);
}

/** Of `GetFileAttributesW`. */
const HIDDEN = 0x2;
const NO_FILE = 0xffffffff;

/** What Windows hides, such as the old names in a home folder that only lead elsewhere, and what other programs do. */
function hiddenOnWindows(): (path: string) => boolean {
  const { symbols } = (kernel ??= openKernel());
  return (path) => {
    const is = symbols.GetFileAttributesW(Buffer.from(`${path}\0`, "utf16le"));
    return basename(path).startsWith(".") || (is !== NO_FILE && (is & HIDDEN) !== 0);
  };
}

function disks(): Folder["folders"] {
  const letters = Array.from({ length: 26 }, (_, i) => `${String.fromCharCode(65 + i)}:`);
  return letters.filter((name) => existsSync(`${name}/`)).map((name) => ({ name, path: `${name}/` }));
}
