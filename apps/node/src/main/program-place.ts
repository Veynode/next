import type { ByHand } from "@veynode/protocol";
import {
  accessSync,
  constants,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

import { answerOf, isWindows } from "../programs";
import { onceFreeSync, tidyAway } from "../store/held";
import { LINK } from "./service";

export const KIND = `${process.platform}-${process.arch}`;
const NAME = "@veynode/cli";

/** A new version in the place of this one. */
type Placed = {
  /** What starts it. */
  program: string;
  /** Puts the old one back. */
  undo: () => void;
  /** Lets go of the old one. */
  keep: () => void;
};

/** Where this program was installed, and how another version takes its place there. */
export type Place = {
  /** Where a version is kept until then: all that belongs there, with `program` in it. */
  folderOf: (version: string) => string;
  program: string;
  /** npm has the program in a package of its own, in the one with the command. */
  hasCommand: boolean;
  /** Has everything ready beside the old one, so that `put` takes no time. */
  prepare: (version: string) => Promise<{ put: () => Placed }>;
};

const isIn = (file: string, folder: string) => existsSync(folder) && file.startsWith(realpathSync(folder) + sep);

/** As install.sh does it: each version in a folder of its own, and a link to the one that counts. */
function fromScript(programs: string, old: string, link: string): Place {
  const folderOf = (version: string) => join(programs, version);
  /** One that leads elsewhere is not ours. */
  const isOurs = lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink() && isIn(realpathOr(link), programs);
  const lead = (to: string) => {
    if (!isOurs) return;
    rmSync(`${link}.new`, { force: true });
    symlinkSync(to, `${link}.new`);
    renameSync(`${link}.new`, link);
  };
  return {
    ...{ folderOf, program: "veynode", hasCommand: false },
    prepare: async (version) => ({
      put: () => {
        const program = join(folderOf(version), "veynode");
        lead(program);
        const keep = () => {
          for (const name of readdirSync(programs))
            if (name !== version) rmSync(join(programs, name), { recursive: true, force: true });
        };
        return { program, undo: () => lead(old), keep };
      },
    }),
  };
}

const realpathOr = (file: string): string => {
  try {
    return realpathSync(file);
  } catch {
    return file;
  }
};

/** The names in there that are no version: see `install.ps1`. */
const [CURRENT, BIN] = ["current", "bin"];

/** As install.ps1 does it: each version in a folder of its own, a link to that folder, and a command that names it. */
function fromPowerShell(programs: string, old: string): Place {
  const folderOf = (version: string) => join(programs, version);
  const current = join(programs, CURRENT);
  const lead = (version: string) => {
    // Only the link goes, and not where it leads.
    if (lstatSync(current, { throwIfNoEntry: false })) onceFreeSync(() => unlinkSync(current));
    // A junction takes no right that only an administrator has.
    symlinkSync(folderOf(version), current, "junction");
    mkdirSync(join(programs, BIN), { recursive: true });
    const command = `@"%~dp0..\\${version}\\vn.exe" %* & exit /b\r\n`;
    onceFreeSync(() => writeFileSync(join(programs, BIN, "vn.cmd"), command));
  };
  return {
    ...{ folderOf, program: "veynode.exe", hasCommand: false },
    prepare: async (version) => ({
      put: () => {
        lead(version);
        const keep = () => {
          // What still runs, as this one does, goes the next time.
          for (const name of readdirSync(programs))
            if (![version, CURRENT, BIN].includes(name)) tidyAway(join(programs, name));
        };
        return { program: join(folderOf(version), "vn.exe"), undo: () => lead(basename(dirname(old))), keep };
      },
    }),
  };
}

/**
 * Moves a folder. Windows moves none with a program in it that runs, but it does move that program: so there it goes file
 * by file. All of it or nothing.
 */
export function moveAll(from: string, to: string, windows = isWindows): void {
  if (!windows) return renameSync(from, to);
  const moved: [string, string][] = [];
  try {
    for (const { name, parentPath } of readdirSync(from, { recursive: true, withFileTypes: true }).filter(
      (entry) => !entry.isDirectory(),
    )) {
      const file = join(parentPath, name);
      const there = join(to, relative(from, file));
      mkdirSync(dirname(there), { recursive: true });
      onceFreeSync(() => renameSync(file, there));
      moved.push([file, there]);
    }
  } catch (error) {
    for (const [file, there] of moved.reverse()) onceFreeSync(() => renameSync(there, file));
    throw error;
  }
  // Only empty folders are left. One that somebody is in stays, which is in nobody's way.
  tidyAway(from);
}

/** On a Mac it takes no room, and no time, on the same disk. */
export async function copyAll(from: string, to: string): Promise<void> {
  if (isWindows) return cpSync(from, to, { recursive: true });
  // Not `cpSync`: links and rights stay as they are.
  const said = await answerOf(
    ["cp", "-R", "-p", "-P", ...(process.platform === "darwin" ? ["-c"] : []), from, to],
    process.env,
    5 * 60_000,
  );
  if (said?.code !== 0) throw new Error(said?.text.trim() || "cp did not end as it should");
}

/** As `npm install -g` does it: the package is another one, at the same place. `cli`: its folder. */
function fromNpm(cli: string, updates: string, old: string): Place {
  const folderOf = (version: string) => join(updates, version);
  return {
    ...{
      folderOf,
      program: join("node_modules", `${NAME}-${KIND}`, `veynode${isWindows ? ".exe" : ""}`),
      hasCommand: true,
    },
    prepare: async (version) => {
      // By the names that npm itself gives to what it puts aside, and cleans up after.
      const beside = (what: string) => join(dirname(cli), `.cli-${what}${crypto.randomUUID().slice(0, 8)}`);
      const [coming, before] = [beside("n"), beside("o")];
      // On Windows the program of an earlier update still ran, and could not go.
      if (isWindows)
        for (const name of readdirSync(dirname(cli))) if (name.startsWith(".cli-o")) tidyAway(join(dirname(cli), name));
      try {
        // The other one may be on another disk.
        await copyAll(folderOf(version), coming);
      } catch (error) {
        tidyAway(coming);
        throw new Error(`It could not be put beside ${cli}: ${(error as Error).message}`, { cause: error });
      }
      return {
        put: () => {
          moveAll(cli, before);
          try {
            moveAll(coming, cli);
          } catch (error) {
            moveAll(before, cli);
            throw error;
          }
          return {
            program: old,
            undo: () => {
              moveAll(cli, coming);
              moveAll(before, cli);
              tidyAway(coming);
            },
            keep: () => {
              tidyAway(before);
              tidyAway(updates);
            },
          };
        },
      };
    },
  };
}

const mayWrite = (folder: string) => {
  try {
    // Windows only says there whether it is marked as read-only.
    if (isWindows) rmdirSync(mkdtempSync(join(folder, ".vn-")));
    else accessSync(folder, constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

const nameIn = (folder: string): unknown => {
  try {
    return (JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { name?: unknown }).name;
  } catch {
    return undefined;
  }
};

/** `why`: another version cannot take its place. `root`: Veynode's folder. */
export function placeOf(
  program: string,
  root: string,
  link = LINK,
  windows = isWindows,
): Place | { why: ByHand["why"] } {
  const old = realpathSync(program);
  const programs = join(root, "program");
  if (isIn(old, programs)) {
    if (!mayWrite(programs)) return { why: "permission" };
    return windows ? fromPowerShell(programs, old) : fromScript(programs, old, link);
  }
  // <cli>/node_modules/@veynode/cli-darwin-arm64/veynode: others than npm put the two side by side, or link them.
  const cli = resolve(dirname(old), "../../..");
  if (!cli.endsWith(join("node_modules", NAME)) || nameIn(cli) !== NAME) return { why: "unknown" };
  return mayWrite(dirname(cli)) && mayWrite(cli) ? fromNpm(cli, join(root, "update"), old) : { why: "permission" };
}

/** What a person types for it. `at`: where this program is. */
export function commandFor(at: string, why: ByHand["why"], version: string, root: string): string {
  const old = realpathOr(at);
  if (isIn(old, join(root, "program")))
    return isWindows
      ? "irm https://veynode.com/next/install.ps1 | iex"
      : "curl -fsSL https://veynode.com/next/install.sh | sh";
  if (old.includes(`${sep}.bun${sep}`)) return `bun install -g ${NAME}@${version}`;
  if (old.includes(`${sep}.pnpm${sep}`)) return `pnpm add -g ${NAME}@${version}`;
  return `${why === "permission" && !isWindows ? "sudo " : ""}npm install -g ${NAME}@${version}`;
}
