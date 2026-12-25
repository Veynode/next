import type { FileEntry, FileListing, FoundFiles } from "@veynode/protocol";
import { existsSync, statSync } from "node:fs";
import { readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

import { answerOf, find } from "../programs";
import { isInside } from "./file";

/** They are Git's and the Finder's. */
const HIDDEN = new Set([".git", ".DS_Store"]);
const MOST_FOUND = 200;
/** So many files and folders are looked at where Git does not know them. */
const MOST_WALKED = 20_000;
/** In the home folder: macOS asks the person before a program looks into these, and lets it wait for the answer. */
const GUARDED = ["Desktop", "Documents", "Downloads", "Library", "Movies", "Music", "Pictures"];

/**
 * Looks at what is in these folders of `root`: folders first, then files. Null: it is still the `known` version. To be
 * asked again and again: Git is only started when something is different.
 */
export function listFiles(root: string, folders: string[], known?: string): () => Promise<FileListing | null> {
  let before: string | undefined;
  return async () => {
    const listed = await Promise.all(folders.map((path) => folderIn(root, path)));
    const there = listed.filter((folder) => folder !== undefined);
    const now = JSON.stringify(there);
    if (now === before) return null;
    before = now;
    const ignored = await ignoredOf(there);
    const answer = there.map(({ path, at, entries }) => ({
      path,
      entries: entries.map((entry) =>
        ignored.has(join(at, entry.name)) ? { ...entry, ignored: true as const } : entry,
      ),
    }));
    const version = Bun.hash(JSON.stringify(answer)).toString(36);
    return version === known ? null : { version, folders: answer };
  };
}

/** Where those of these folders are that may be listed. */
export async function placesOf(root: string, folders: string[]): Promise<string[]> {
  const places = await Promise.all(folders.map((path) => placeOf(root, path).catch(() => undefined)));
  return [...new Set(places.filter((at) => at !== undefined))];
}

async function placeOf(root: string, path: string): Promise<string | undefined> {
  const at = await realpath(join(root, path));
  return path === "" || (await isInside(at, root)) ? at : undefined;
}

/** `at`: where it is, without links on the way. `rules`: when what Git ignores there was last changed. */
type Listed = { path: string; at: string; rules: number | undefined; entries: FileEntry[] };

const { compare } = new Intl.Collator("en", { numeric: true });

async function folderIn(root: string, path: string): Promise<Listed | undefined> {
  try {
    const at = await placeOf(root, path);
    if (at === undefined) return undefined;
    const found = await readdir(at, { withFileTypes: true });
    const entries = await Promise.all(
      found
        .filter(({ name }) => !HIDDEN.has(name))
        .map(async (entry): Promise<FileEntry> => {
          const { name } = entry;
          const isFolder = entry.isSymbolicLink()
            ? await stat(join(at, name))
                .then((to) => to.isDirectory())
                .catch(() => false)
            : entry.isDirectory();
          return isFolder ? { name, folder: true } : { name };
        }),
    );
    entries.sort((a, b) => Number(b.folder ?? 0) - Number(a.folder ?? 0) || compare(a.name, b.name));
    const rules = statSync(join(at, ".gitignore"), { throwIfNoEntry: false })?.mtimeMs;
    return { path, at, rules, entries };
  } catch {
    // It is gone, no folder, or not for this program to read.
    return undefined;
  }
}

/** From so many on, Git is asked twice: for fewer to start it once more takes longer than that saves. */
const MANY_PATHS = 500;

/** Those that Git ignores. Each repository is asked for its own: one inside another refuses to speak of it. */
async function ignoredOf(folders: Listed[]): Promise<Set<string>> {
  const asked = new Map<string, string[]>();
  for (const { at, entries } of folders) {
    const top = repositoryOf(at);
    if (top === undefined) continue;
    asked.set(top, [...(asked.get(top) ?? []), ...entries.map(({ name }) => join(at, name))]);
  }
  const said = await Promise.all(
    [...asked].map(async ([top, paths]) => {
      // With the index Git goes through all of that for each path, so of many only those that match the rules are asked.
      const some =
        paths.length < MANY_PATHS
          ? paths
          : await git(top, ["check-ignore", "--no-index", "-z", "--stdin"], paths.join("\0"));
      if (!some?.length) return [];
      // What is in the index is not ignored, whatever the rules say.
      return (await git(top, ["check-ignore", "-z", "--stdin"], some.join("\0"))) ?? [];
    }),
  );
  return new Set(said.flat());
}

/** Whether Git leaves a file out of what is shared, whether it is there or not. Yes where there is no repository. */
export async function isIgnored(path: string): Promise<boolean> {
  const top = repositoryOf(dirname(path));
  return top === undefined || ((await git(top, ["check-ignore", "-z", "--stdin"], path)) ?? []).length > 0;
}

/** The top of the repository a folder is in. Without one Git is not started: on a new Mac it would offer to install itself. */
export function repositoryOf(folder: string): string | undefined {
  if (existsSync(join(folder, ".git"))) return folder;
  const parent = dirname(folder);
  return parent === folder ? undefined : repositoryOf(parent);
}

/** The paths Git answers with. Undefined where it cannot say. */
async function git(cwd: string, args: string[], input = ""): Promise<string[] | undefined> {
  const program = find("git");
  if (!program) return undefined;
  // Set while Git runs one of its hooks. They would turn it to that repository.
  const env = { ...process.env, GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_INDEX_FILE: undefined };
  const said = await answerOf([program, "--no-optional-locks", ...args], env, 10_000, { cwd, input });
  // 1 is for "none of these".
  return said?.code === 0 || said?.code === 1 ? said.out.split("\0").filter(Boolean) : undefined;
}

/** The files in a folder with all of these words in their path. */
export async function findFiles(root: string, text: string): Promise<FoundFiles> {
  const at = await realpath(root);
  const words = plain(text).split(/\s+/).filter(Boolean);
  const known = repositoryOf(at) && (await git(at, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]));
  const { paths, cut } = known ? { paths: known, cut: false } : await walk(at);
  const found = paths
    .flatMap((path) => {
      const whole = plain(path);
      if (!words.every((word) => whole.includes(word))) return [];
      const name = basename(whole);
      // Words of its name count for more than words of the way there.
      const elsewhere = words.filter((word) => !name.includes(word)).length;
      return [{ path, rank: 2 * elsewhere + (name.startsWith(words[0]!) ? 0 : 1) }];
    })
    .sort((a, b) => a.rank - b.rank || a.path.length - b.path.length || compare(a.path, b.path));
  const shown: string[] = [];
  let more = cut;
  for (const { path } of found) {
    // Git also names those that were deleted, repositories inside this one, and those in conflict more than once.
    if (path === shown.at(-1) || !statSync(join(at, path), { throwIfNoEntry: false })?.isFile()) continue;
    if (shown.length === MOST_FOUND) {
      more = true;
      break;
    }
    shown.push(path);
  }
  return { paths: shown, more };
}

/** As it is compared: macOS may keep a letter and its accent apart. */
const plain = (text: string) => text.normalize("NFC").toLowerCase();

/** The files in a folder, the nearest first. `cut`: not every folder was looked at. */
async function walk(root: string): Promise<{ paths: string[]; cut: boolean }> {
  const guarded = root === homedir() ? GUARDED : [];
  const paths: string[] = [];
  const folders = [""];
  let left = MOST_WALKED;
  let cut = false;
  for (const folder of folders) {
    if (left <= 0) return { paths, cut: true };
    const entries = await readdir(join(root, folder), { withFileTypes: true }).catch(() => []);
    left -= entries.length;
    for (const entry of entries) {
      const { name } = entry;
      if (HIDDEN.has(name)) continue;
      const path = folder ? `${folder}/${name}` : name;
      if (!entry.isDirectory()) paths.push(path);
      else if (guarded.includes(path)) cut = true;
      else if (name !== "node_modules") folders.push(path);
    }
  }
  return { paths, cut };
}
