import type { Folder } from "@veynode/protocol";
import { readdir, realpath, stat } from "node:fs/promises";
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
