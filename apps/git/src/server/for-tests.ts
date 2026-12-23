import { afterEach, beforeEach } from "bun:test";
import type { GitChanges } from "../git";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { git } from "./command";
import { Repository } from "./repository";

export let home: string;
export let top: string;
const settings = process.env.GIT_CONFIG_GLOBAL;

export const run = async (...args: string[]) => (await git(top, args)).toString().trim();
export const put = (path: string, text: string | Buffer) => writeFileSync(join(top, path), text);
export const read = (path: string) => readFileSync(join(top, path), "utf8");
export const open = async () => (await Repository.of(top))!;
export const brief = ({ files }: GitChanges) =>
  files.map(({ path, kind, lines }) => `${kind} ${path} ${lines ? `+${lines.added} -${lines.deleted}` : "?"}`);

/** For a repository of another kind. */
export const setTop = (folder: string) => void (top = folder);

/** A new one for each test of a file. */
export function eachInItsOwn(): void {
  beforeEach(async () => {
    home = realpathSync(mkdtempSync(join(tmpdir(), "veynode-git-")));
    // Not what this computer's own settings make of it: signing, hooks, another first branch.
    writeFileSync(
      join(home, "config"),
      "[user]\nname = Veynode\nemail = veynode@example.com\n[init]\ndefaultBranch = main\n",
    );
    process.env.GIT_CONFIG_GLOBAL = join(home, "config");
    top = join(home, "work");
    mkdirSync(join(top, "src"), { recursive: true });
    await run("init", "--quiet");
  });

  afterEach(() => {
    if (settings === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = settings;
    rmSync(home, { recursive: true, force: true });
  });
}

export async function firstCommit() {
  put("a.txt", "one\ntwo\n");
  put("src/b.txt", "b\n");
  put("gone.txt", "x\n");
  await run("add", "--all");
  await run("commit", "--quiet", "--message=first");
}

export async function withRemote() {
  await git(home, ["init", "--quiet", "--bare", "remote.git"]);
  await run("remote", "add", "origin", join(home, "remote.git"));
}
