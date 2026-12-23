import { chmod, lstat, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Run } from "./replay";

/** Half of the files here may be another repository's: writing them all takes its time. */
const LONG_MS = 5 * 60_000;
/** No command takes more names than this. */
const MOST_NAMES = 1000;

type Env = Record<string, string>;

const namesIn = (said: Buffer) => said.toString().split("\0").filter(Boolean);
/** The folders a path is in, the outermost first. */
const above = (path: string) => [...path.matchAll(/\//g)].map(({ index }) => path.slice(0, index));

/** How a name is told from others on this disk: `A` and `a` may be the same file. */
export async function asOnDisk(run: Run): Promise<(name: string) => string> {
  const said = await run(["config", "--type=bool", "--get", "core.ignorecase"]).catch(() => "");
  return said.toString().trim() === "true" ? (name) => name.normalize("NFC").toLowerCase() : (name) => name;
}

/** Those of `paths` that are, or have in them, or are in, one of `others`: a file and a folder cannot both be there. */
export function meeting(paths: string[], others: string[], named: (name: string) => string): string[] {
  const names = new Set(others.map(named));
  const folders = new Set([...names].flatMap(above));
  return paths.filter((path) => {
    const name = named(path);
    return names.has(name) || folders.has(name) || above(name).some((folder) => names.has(folder));
  });
}

/**
 * What Git does not know and would write over, or delete, to have files at these paths. It says nothing of that itself
 * when it ignores what is there, or when that is in another repository.
 */
export async function inTheWay(run: Run, top: string, paths: string[]): Promise<string[]> {
  const known = new Map<string, Promise<"folder" | "file" | undefined>>();
  const kindOf = (path: string) => {
    const kind =
      known.get(path) ??
      lstat(join(top, path)).then(
        (at) => (at.isDirectory() ? "folder" : "file"),
        () => undefined,
      );
    known.set(path, kind);
    return kind;
  };
  const [files, folders] = [new Set<string>(), new Set<string>()];
  for (const path of paths) {
    let kind: Awaited<ReturnType<typeof kindOf>> = "folder";
    for (const at of [...above(path), path]) {
      kind = await kindOf(at);
      if (kind === "file") files.add(at);
      if (kind !== "folder") break;
    }
    if (kind === "folder") folders.add(path);
  }
  const found: string[] = [];
  if (files.size > 0) {
    const named = await asOnDisk(run);
    const tracked = new Set(namesIn(await run(["ls-files", "-z"])).map(named));
    found.push(...[...files].filter((path) => !tracked.has(named(path))));
  }
  const all = [...folders];
  for (let i = 0; i < all.length; i += MOST_NAMES)
    found.push(...namesIn(await run(["ls-files", "--others", "-z", "--", ...all.slice(i, i + MOST_NAMES)])));
  return found;
}

/** `everywhere`: also to the folders that a sparse checkout leaves out. */
const readTree = (everywhere: boolean) => ["read-tree", "-m", "-u", ...(everywhere ? ["--no-sparse-checkout"] : [])];

/** Whether `bring` would do it. It fails when a file is another one than in the index, and changes nothing. */
export async function canBring(run: Run, from: string, to: string, env: Env, everywhere = false): Promise<void> {
  await run([...readTree(everywhere), "--dry-run", from, to], { env, timeout: LONG_MS });
}

/**
 * Takes the files from one tree to another, all of them or none. `env`: for an index that is as `from`, and then as
 * `to`. `folder`: for files of its own.
 */
export async function bring(
  run: Run,
  top: string,
  from: string,
  to: string,
  env: Env,
  folder: string,
  everywhere = false,
): Promise<void> {
  await canBring(run, from, to, env, everywhere);
  try {
    await run([...readTree(everywhere), from, to], { env, timeout: LONG_MS });
  } catch (error) {
    // Git stops at a file it cannot write, and leaves those before it.
    const { message } = error as Error;
    const isBack = await takeBack(run, top, from, to, env, folder).then(
      () => true,
      () => false,
    );
    throw new Error(`${message}. ${isBack ? "Nothing was changed" : "Some files could not be written back"}`);
  }
}

/** Those that are as in `to` by now are to be as in `from` again, but for `mine`: they were like that before. */
export async function takeBack(
  run: Run,
  top: string,
  from: string,
  to: string,
  env: Env,
  folder: string,
  mine: ReadonlySet<string> = new Set(),
): Promise<void> {
  const goal = { GIT_INDEX_FILE: join(folder, "goal") };
  await run(["read-tree", to], { env: goal });
  const asked = ["diff", "--name-only", "--no-renames", "-z"];
  const [between, fresh, gone, others] = await Promise.all([
    run([...asked, from, to, "--"]).then(namesIn),
    run([...asked, "--diff-filter=A", from, to, "--"]).then(namesIn),
    run([...asked, "--diff-filter=D", from, to, "--"]).then(namesIn),
    // Those that Git has not come to, or that somebody else wrote a moment ago.
    run([...asked, "--diff-filter=d"], { env: goal, timeout: LONG_MS }).then(namesIn),
  ]);
  const [isOther, isFresh] = [new Set(others), new Set(fresh)];
  const written = between.filter((path) => !isOther.has(path) && !mine.has(path));
  // It is not there when a file is in the place of its folder.
  for (const path of written) if (isFresh.has(path)) await rm(join(top, path), { force: true }).catch(() => undefined);
  // One that Git has deleted, and that is there, is somebody else's by now.
  const isTheirs = new Set<string>();
  for (const path of gone)
    if ((await lstat(join(top, path)).catch(() => undefined))?.isDirectory() === false) isTheirs.add(path);
  const before = written.filter((path) => !isFresh.has(path) && !isTheirs.has(path));
  if (before.length === 0) return;
  const write = (paths: string[]) =>
    run(["checkout-index", "--force", "-z", "--stdin"], { env, input: paths.join("\0"), timeout: LONG_MS });
  try {
    await write(before);
  } catch (error) {
    // It ends at the first that a filter does not give back.
    for (const path of before) await write([path]).catch(() => undefined);
    throw error;
  }
}

/** Gives a file other bytes, all at once: what it has may be nowhere else, and there may be no room for them. */
export async function rewrite(path: string, bytes: Buffer): Promise<void> {
  const beside = `${path}.${process.pid}.new`;
  try {
    const { mode } = await stat(path);
    await writeFile(beside, bytes, { flag: "wx" });
    await chmod(beside, mode);
    await rename(beside, path);
  } catch (error) {
    await rm(beside, { force: true });
    throw error;
  }
}
