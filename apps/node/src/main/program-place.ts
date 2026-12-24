import type { ByHand } from "@veynode/protocol";
import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

import { answerOf } from "../programs";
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

/** As `npm install -g` does it: the package is another one, at the same place. `cli`: its folder. */
function fromNpm(cli: string, updates: string, old: string): Place {
  const folderOf = (version: string) => join(updates, version);
  return {
    ...{ folderOf, program: join("node_modules", `${NAME}-${KIND}`, "veynode"), hasCommand: true },
    prepare: async (version) => {
      // By the names that npm itself gives to what it puts aside, and cleans up after.
      const beside = (what: string) => join(dirname(cli), `.cli-${what}${crypto.randomUUID().slice(0, 8)}`);
      const [coming, before] = [beside("n"), beside("o")];
      // The other one may be on another disk. Not `cpSync`: links and rights stay as they are.
      const said = await answerOf(["cp", "-R", "-p", "-P", folderOf(version), coming], process.env, 5 * 60_000);
      if (said?.code !== 0) {
        rmSync(coming, { recursive: true, force: true });
        throw new Error(`It could not be put beside ${cli}: ${said?.text.trim() ?? "it took too long"}`);
      }
      return {
        put: () => {
          renameSync(cli, before);
          try {
            renameSync(coming, cli);
          } catch (error) {
            renameSync(before, cli);
            throw error;
          }
          return {
            program: old,
            undo: () => {
              renameSync(cli, coming);
              renameSync(before, cli);
              rmSync(coming, { recursive: true, force: true });
            },
            keep: () => {
              rmSync(before, { recursive: true, force: true });
              rmSync(updates, { recursive: true, force: true });
            },
          };
        },
      };
    },
  };
}

const mayWrite = (folder: string) => {
  try {
    accessSync(folder, constants.W_OK);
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
export function placeOf(program: string, root: string, link = LINK): Place | { why: ByHand["why"] } {
  const old = realpathSync(program);
  const programs = join(root, "program");
  if (isIn(old, programs)) return mayWrite(programs) ? fromScript(programs, old, link) : { why: "permission" };
  // <cli>/node_modules/@veynode/cli-darwin-arm64/veynode: others than npm put the two side by side, or link them.
  const cli = resolve(dirname(old), "../../..");
  if (!cli.endsWith(join("node_modules", NAME)) || nameIn(cli) !== NAME) return { why: "unknown" };
  return mayWrite(dirname(cli)) && mayWrite(cli) ? fromNpm(cli, join(root, "update"), old) : { why: "permission" };
}

/** What a person types for it. `at`: where this program is. */
export function commandFor(at: string, why: ByHand["why"], version: string, root: string): string {
  const old = realpathOr(at);
  if (isIn(old, join(root, "program"))) return "curl -fsSL https://veynode.com/next/install.sh | sh";
  if (old.includes(`${sep}.bun${sep}`)) return `bun install -g ${NAME}@${version}`;
  if (old.includes(`${sep}.pnpm${sep}`)) return `pnpm add -g ${NAME}@${version}`;
  return `${why === "permission" ? "sudo " : ""}npm install -g ${NAME}@${version}`;
}
