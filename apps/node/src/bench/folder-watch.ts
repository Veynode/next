import { type FSWatcher, statSync, watch } from "node:fs";

import { isWindows } from "../programs";
import { isElsewhere } from "./elsewhere";

/** Of more, none is watched: a Mac begins anew with all it watches for each that is added. */
const MOST_FOLDERS = 30;
/** After so many changes it is told that it failed: with a build in the folder, to look now and then costs less. */
const MOST_CHANGES = 30;
/** A page asks again after each answer. On a Mac the others would miss what changes while a watch ends or begins. */
const KEPT_MS = 5000;

/** Folders, without those in them: one may be `node_modules`. `names`: only what is called so there matters. */
export type Place = { folders: string[]; names?: string[] };
type Heard = { changed: () => void; failed: () => void };
type Kept = {
  watcher: FSWatcher;
  is: string;
  heard: Set<{ changed: (name: string | null) => void; failed: () => void }>;
  idle: Timer | undefined;
};

/** What is watched, by folder: one watch for all that follow it. */
const kept = new Map<string, Kept>();

/** A disk may write a name in another way than who asks for it. */
const alike = (name: string) => name.normalize("NFC").toLowerCase();

/**
 * Hears what changes there. Returns what ends it, or undefined where not all of it can be watched. `failed`: from then
 * on nothing is heard.
 */
export function watchFolders({ folders, names }: Place, { changed, failed }: Heard): (() => void) | undefined {
  // On Windows nobody could rename or delete one.
  if (isWindows || folders.length === 0 || folders.length > MOST_FOLDERS) return undefined;
  const wanted = names && new Set(names.map(alike));
  let changes = 0;
  const heard = {
    changed: (name: string | null) => {
      if (!name || !wanted || wanted.has(alike(name))) changed();
      if (++changes > MOST_CHANGES) heard.failed();
    },
    failed: () => {
      end(0);
      failed();
    },
  };
  const joined: Kept[] = [];
  const end = (keptMs = KEPT_MS) => {
    for (const one of joined.splice(0)) {
      one.heard.delete(heard);
      if (one.heard.size > 0) continue;
      clearTimeout(one.idle);
      one.idle = setTimeout(() => drop(one), keptMs).unref();
    }
  };
  try {
    for (const folder of folders) {
      const one = keptOf(folder);
      clearTimeout(one.idle);
      one.heard.add(heard);
      joined.push(one);
    }
    return () => end();
  } catch {
    // It has just gone or is on another computer, or Linux has no watch left.
    end();
    return undefined;
  }
}

function keptOf(folder: string): Kept {
  const before = kept.get(folder);
  // First of all: that computer may be gone, and all of the node would wait for it.
  if (!before && isElsewhere(folder)) throw new Error("Only what this computer changes there would be told");
  // Linux may give the number of a folder that is gone to the next one.
  const { ino, birthtimeMs } = statSync(folder);
  const is = `${ino}-${birthtimeMs}`;
  if (before?.is === is) return before;
  // Linux watches the folder and not its name: this is another one.
  if (before) drop(before);
  const heard: Kept["heard"] = new Set();
  const watcher = watch(folder, (_, name) => {
    for (const { changed } of [...heard]) changed(name);
  });
  const one: Kept = { watcher, is, heard, idle: undefined };
  watcher.on("error", () => drop(one));
  kept.set(folder, one);
  return one;
}

function drop(one: Kept): void {
  for (const [folder, other] of kept) if (other === one) kept.delete(folder);
  for (const { failed } of [...one.heard]) failed();
  clearTimeout(one.idle);
  one.watcher.close();
}
