import { filesIn, type SessionEvent } from "@veynode/protocol";
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { isElsewhere } from "../bench/elsewhere";
import { findFiles, repositoryOf } from "../bench/files";
import type { Log } from "./log";
import { callIn, parentOf } from "./outline";

/** So many of the last places are looked at, and so many repositories are searched. */
const MOST_PLACES = 300;
const MOST_SEARCHED = 8;
/** A path in a command: from the root, from the home folder, or out of the folder it runs in. */
const PATH = /(?<![\p{L}\p{N}._+@%~/:-])(?:~|\.\.(?:\/\.\.)*)?(?:\/[\p{L}\p{N}._+@%~-]+)+/gu;

const atHome = (path: string) => path.replace(/^~(?=\/)/, homedir());
const isFile = (path: string) => {
  try {
    return statSync(path).isFile();
  } catch {
    // Nothing is there, or a file is where a folder would be.
    return false;
  }
};
const endsWith = (path: string, name: string) => path === name || path.endsWith(`/${name}`);

/** The files the agent has linked to in what it said, or has in backticks, as it wrote them. Either may have come in pieces. */
export function namedIn(log: Log): string[] {
  /** By who said it: a subagent may say something while the agent does. */
  const said = new Map<string | undefined, string>();
  for (const { update } of log.only(["words"]) as Generator<Extract<SessionEvent, { type: "update" }>>)
    if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text")
      said.set(parentOf(update), (said.get(parentOf(update)) ?? "") + update.content.text);
  return [...said.values()].flatMap(filesIn);
}

/** Whether one of these names means this file, as it is written. */
export const isNamed = (names: string[], cwd: string, path: string): boolean =>
  names.some((name) => resolve(cwd, atHome(name)) === path);

/** The files and folders that the agent's calls were about, the last one first, also those outside the chat's folder. */
function placesIn(log: Log, cwd: string): string[] {
  const places = new Set<string>();
  const add = (path: string) => {
    const place = resolve(cwd, atHome(path));
    // The last time counts.
    places.delete(place);
    places.add(place);
  };
  for (const event of log.only(["update", "permission"])) {
    const call = callIn(event);
    if (!call) continue;
    const input = (call.rawInput ?? {}) as Record<string, unknown>;
    for (const said of Object.values(typeof input === "object" ? input : {})) {
      const words = Array.isArray(said) ? said.join(" ") : said;
      if (typeof words === "string") for (const [path] of words.matchAll(PATH)) add(path);
    }
    for (const { path } of call.locations ?? []) add(path);
  }
  return [...places]
    .reverse()
    .filter((path) => !isElsewhere(path))
    .slice(0, MOST_PLACES);
}

/**
 * Where a file is that the agent calls by its name, or by a path from some folder: it may work in another repository or
 * worktree than the chat's folder, and then says `rfb.test.ts` or `src/rfb.test.ts`. Undefined: nowhere.
 */
export async function whereIs(log: Log, cwd: string, written: string): Promise<string | undefined> {
  const here = resolve(cwd, atHome(written));
  if (/^(?:~?\/|\.\.\/)/.test(written)) return here;
  const name = written.replace(/^(?:\.\/)+/, "");
  if (name.includes("/") && isFile(here)) return here;
  const places = placesIn(log, cwd);
  const worked = places.find((path) => endsWith(path, name) && isFile(path));
  if (worked !== undefined) return worked;
  if (isFile(here)) return here;

  const search = async (folder: string) => {
    const { paths } = await findFiles(folder, name).catch(() => ({ paths: [] }));
    const found = paths.find((path) => endsWith(path, name));
    return found === undefined ? undefined : join(folder, found);
  };
  const own = await search(cwd);
  if (own !== undefined) return own;

  const tops = new Set<string>();
  for (const place of places) {
    const top = repositoryOf(place);
    // From where it worked up to the top of that repository. Outside of one there is no telling where to stop.
    for (let folder = place; ; folder = dirname(folder)) {
      if (isFile(join(folder, name))) return join(folder, name);
      if (top === undefined || folder === top) break;
    }
    if (top !== undefined && top !== cwd) tops.add(top);
  }
  for (const top of [...tops].slice(0, MOST_SEARCHED)) {
    const found = await search(top);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Whether `whereIs` may have led here: the agent named a file so, and worked in this folder or repository. */
export function isWhereItWorked(log: Log, names: string[], cwd: string, path: string): boolean {
  if (!names.some((name) => endsWith(path, name.replace(/^(?:\.\/)+/, "")))) return false;
  const top = repositoryOf(dirname(path));
  return placesIn(log, cwd).some(
    (place) => path === place || path.startsWith(`${place}/`) || (top !== undefined && repositoryOf(place) === top),
  );
}
