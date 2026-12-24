import type { Folder } from "@veynode/protocol";
import { mkdir, readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const { compare } = new Intl.Collator("en", { numeric: true });

/** The folders in a folder, by name, without the hidden ones. One that is only linked to is where it really is. */
export async function listFolders(path: string = homedir()): Promise<Folder> {
  const here = resolve(path);
  const entries = await readdir(here, { withFileTypes: true });
  const parent = dirname(here);
  const folders = await Promise.all(
    entries.map(async (entry) => {
      const path = join(here, entry.name);
      if (entry.name.startsWith(".")) return [];
      if (entry.isDirectory()) return [{ name: entry.name, path }];
      // A program says of itself that it runs there, and not at the link.
      const to = entry.isSymbolicLink() && (await realpath(path).catch(() => undefined));
      const isFolder = to && (await stat(to).catch(() => undefined))?.isDirectory();
      return isFolder ? [{ name: entry.name, path: to }] : [];
    }),
  );
  return {
    path: here,
    parent: parent === here ? null : parent,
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
