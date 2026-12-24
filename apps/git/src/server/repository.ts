import type {
  GitBlame,
  GitChanges,
  GitCommitDetail,
  GitCommitOf,
  GitComparison,
  GitConflict,
  GitFile,
  GitLog,
  GitLogOf,
  GitOmitted,
  GitPart,
  GitScope,
  GitSide,
  GitStash,
  GitStatus,
  GitTake,
  GitText,
  Moved,
} from "../git";
import { BOTH_NEW, CONFLICTS, FOLLOWS, LEAVES, TAKES_ALONG } from "../git";
import { existsSync, type Stats } from "node:fs";
import { lstat, mkdir, mkdtemp, readFile, readlink, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { withBlocks } from "./blocks";
import { git, GitError } from "./command";
import {
  asItEnded,
  asksForMessage,
  hasMarks,
  HEADS,
  MARK_SIZE,
  readHead,
  readStart,
  readUnderWay,
  REBASING,
  SEQUENCE,
  versionsOf,
} from "./conflicts";
import { asOnDisk, bring, canBring, inTheWay, meeting, rewrite, takeBack } from "./files";
import { readBlame, readCommit, readLog } from "./history";
import { copyIndex, freeFromDead, holdIndex } from "./index-lock";
import { filesOf, mergedTree, replay, treeAfter, type Run, type Step } from "./replay";
import { readStashes } from "./stashes";

/** A list longer than this is cut: nobody reads it, and it is sent with every change. */
const MOST_FILES = 300;
/** What Git calls the kind of a submodule. */
const SUBMODULE = "160000";
const MOST_BRANCHES = 200;
/** So many files that differ are named to Git, which then looks at no others. */
const MOST_NAMED = 300;
/** All their names together: Windows takes 32,767 characters for a whole command. */
const LONGEST_NAMES = 20_000;
/** Whether Git ignores them it is asked of so many names at once, and so many times: with more a look may be quicker. */
const MOST_ASKED = 50;
const MOST_TIMES = 3;
/** After a change to one of these Git may ignore other files than before. It may well ignore itself. */
const SAYS_WHAT_IS_IGNORED = /(^|\/)\.git[^/]*$/;
/** A text larger than this is not shown, and its lines are not counted. */
const MOST_BYTES = 1024 * 1024;
/** Where Git looks for a zero byte, too. */
const BINARY_BYTES = 8000;
/** Of so many files it is remembered whether they are. */
const MOST_KNOWN = 20_000;
/** For what a hook or the network has a part in. */
const LONG_MS = 5 * 60_000;
/** What Git says is read here. Not `LC_ALL=C`: a hook would take each text for ASCII then, and fail at an é. */
const IN_ENGLISH = { LANGUAGE: "en" };
/** Or Git puts aside what is not committed, and keeps it when it stops midway. An older one does not know the option. */
const NO_AUTOSTASH = ["-c", "merge.autoStash=false"];
const LFS_POINTER = "version https://git-lfs.github.com/spec/";
const ONLY_WHOLE = "can only be taken as a whole";
const STASH_MADE = "The stash was made, and has all that you chose";
const OTHER_BRANCH = "This folder is on another branch by now. Nothing was changed";

type Head = {
  /** Null before the first commit. */
  commit: string | null;
  branch: string | null;
  upstream: string | null;
  /** Against the branch it follows. Undefined when it follows none that is there. */
  distance: { ahead: number; behind: number } | undefined;
  untracked: string[];
  /** Those Git knows that are not as in the last commit, conflicts too. */
  changed: string[];
  conflicts: Set<string>;
};

type Refs = Pick<GitStatus, "branches" | "remoteBranches" | "otherBranches" | "refs"> & {
  /** The branch others start from: the remote's, or one with a usual name. */
  main: { ref: string; name: string; commit: string } | undefined;
};

/** As Git writes a path, also on Windows. */
const slashed = (path: string) => (process.platform === "win32" ? path.replaceAll("\\", "/") : path);

/** One repository on this computer. */
export class Repository {
  readonly #top: string;
  /** Its own folder in `.git`; a second worktree shares the rest of that with the first. */
  readonly #folder: string;
  readonly #common: string;
  /** The way from its top to the folder it was found from. */
  readonly #inside: string;
  /** What the files were last compared with. */
  #bases: Partial<Record<GitScope, string>> = {};
  /** What was asked last, by what it is about, with what the answer depends on: until that is another it holds. */
  readonly #known = new Map<string, { on: string; answer: Promise<unknown> }>();
  /** Files as Git keeps them, by their names there: whether one is too large never changes. */
  readonly #isLarge = new Map<string, boolean>();
  /** The last thing that changes something: two at once would fail at Git's lock. */
  #last: Promise<unknown> = Promise.resolve();

  private constructor(top: string, folder: string, common: string, inside: string) {
    this.#top = top;
    this.#folder = folder;
    this.#common = common;
    this.#inside = inside;
  }

  /** The one that `cwd` is in. `own`: only if it starts there, not further up. */
  static async of(cwd: string, own = false): Promise<Repository | null> {
    if (!existsSync(cwd)) throw new Error(`${cwd} is not there any more`);
    if (!Bun.which("git")) return null;
    try {
      const said = await git(
        cwd,
        ["rev-parse", "--show-toplevel", "--absolute-git-dir", "--git-common-dir", "--show-prefix"],
        {
          env: { LC_ALL: "C", ...(own && { GIT_CEILING_DIRECTORIES: dirname(cwd) }) },
        },
      );
      const [top = cwd, folder = "", common = "", inside = ""] = said.toString().split("\n");
      return new Repository(top, folder, slashed(resolve(cwd, common)), inside);
    } catch (error) {
      // In `.git` itself, or in a repository without files, there is nothing to show either.
      if (error instanceof GitError && /not a git repository|must be run in a work tree/.test(error.message))
        return null;
      throw error;
    }
  }

  /** Everything it was asked to change is done, or could not be. */
  get settled(): Promise<unknown> {
    return this.#last;
  }

  /** What to watch to know of every change. */
  get folders(): string[] {
    return [this.#top, ...[this.#folder, this.#common].filter((folder) => !folder.startsWith(`${this.#top}/`))];
  }

  /**
   * Git ignores all of these, so a change to them changes nothing here. False also when that would take long to find
   * out. What it has in a commit it does not ignore, nor a folder with such a file.
   */
  async ignores(paths: string[]): Promise<boolean> {
    let left = paths;
    for (let times = 0; times < MOST_TIMES && left.length > 0; times++) {
      const asked = outermost(left, MOST_ASKED);
      // It does not take the option that all others get. That none is ignored is an error for it.
      const how = ["--no-literal-pathspecs", "check-ignore", "-z", "--stdin"];
      const said = await this.#git(how, { input: [...asked].join("\0") }).catch(() => "");
      const ignored = new Set(said.toString().split("\0").filter(Boolean));
      const folders = [...ignored].map((name) => `${name}/`);
      const isSeen = (path: string) =>
        (!ignored.has(path) || SAYS_WHAT_IS_IGNORED.test(path)) && !folders.some((folder) => path.startsWith(folder));
      const seen = left.filter(isSeen);
      if (seen.length === left.length || seen.some((path) => asked.has(path))) return false;
      left = seen;
    }
    return left.length === 0;
  }

  /** An agent may write all the time, and this is asked again after each time: only what may be another is read. */
  async status(): Promise<GitStatus> {
    await freeFromDead(`${join(this.#folder, "index")}.lock`);
    const [head, { main, ...refs }, hasRemote, stashes] = await Promise.all([
      this.#head(),
      this.#readRefs(),
      this.#hasRemote(),
      this.#stashes(),
    ]);
    const { commit, branch, upstream } = head;
    const base = commit ?? (await this.#nothing());
    const left =
      commit && main && branch !== main.name
        ? await this.#once("left", `${commit} ${main.commit} ${await this.#writtenAt("shallow")}`, () =>
            this.#line(["merge-base", commit, main.commit]).catch(() => null),
          )
        : null;
    this.#bases = { uncommitted: base, ...(left && { wholeBranch: left }) };
    const since =
      left && left !== base
        ? await this.#once("since", `${left} ${base}`, () =>
            this.#names(["diff-tree", "-r", "--name-only", "--no-renames", left, base]),
          )
        : [];
    const uncommitted = this.#changes(base, head);
    const [changes, wholeBranch, distance, message, underWay, wasHere] = await Promise.all([
      uncommitted,
      // Nothing is committed on it yet.
      left === base ? uncommitted : left ? this.#changes(left, head, since) : null,
      head.distance ?? this.#unpushed(head, hasRemote, refs.refs),
      commit ? this.#messageOf(commit) : "",
      this.#underWay(branch),
      head.distance?.ahead && head.distance.behind
        ? this.#once("wasHere", `${commit} ${branch} ${upstream} ${refs.refs}`, () => this.#wasHere(branch))
        : undefined,
    ]);
    const isMain = branch !== null && branch === main?.name;
    const now = { commit, message, branch, ...refs, hasRemote, upstream, ...distance, wasHere, stashes, isMain };
    const conflicts = head.conflicts.size;
    return { top: this.#top, folder: this.#inside, ...now, underWay, conflicts, uncommitted: changes, wholeBranch };
  }

  log(of: GitLogOf, skip: number, most: number): Promise<GitLog> {
    return readLog((args) => this.#git(args), of, skip, most);
  }

  async commitDetail(hash: string): Promise<GitCommitDetail> {
    const commit = await readCommit((args) => this.#git(args), hash);
    const changes = await this.#changes(commit.parents[0] ?? (await this.#nothing()), { commit: commit.hash });
    return { ...commit, changes };
  }

  /** As a commit. The files that Git did not know when it was made are in another one, its third parent. */
  async stashDetail(hash: string): Promise<GitCommitDetail> {
    const stash = await this.commitDetail(hash);
    const [, , fresh] = stash.parents;
    if (fresh === undefined) return stash;
    const others = await this.#changes(await this.#nothing(), { commit: fresh });
    const { files, total, added, deleted } = stash.changes;
    const changes = {
      files: [...files, ...others.files].sort((a, b) => (a.path < b.path ? -1 : 1)).slice(0, MOST_FILES),
      total: total + others.total,
      added: added + others.added,
      deleted: deleted + others.deleted,
    };
    return { ...stash, changes };
  }

  /** What a branch, given in full, has that this one has not. */
  async compare(ref: string): Promise<GitComparison> {
    const tip = await this.#line(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]).catch(() => undefined);
    if (tip === undefined) throw new Error("This branch is gone");
    const [counts, base] = await Promise.all([
      this.#line(["rev-list", "--left-right", "--count", `HEAD...${tip}`]),
      this.#line(["merge-base", "HEAD", tip]).catch(() => this.#nothing()),
    ]);
    const [behind = 0, ahead = 0] = counts.split("\t").map(Number);
    return { ahead, behind, base, tip, changes: await this.#changes(base, { commit: tip }) };
  }

  /** `ref`: a branch in full. Undefined: the file as it is now. */
  async blame(path: string, ref?: string): Promise<GitBlame> {
    const file = await (ref === undefined ? readWorking(join(this.#top, path)) : this.#blob(`${ref}:${path}`));
    if (!file) throw new Error("This branch does not have this file");
    if (file === "large") return { omitted: "large" };
    if (isBinary(file)) return { omitted: "binary" };
    return readBlame((args) => this.#git(args, { timeout: LONG_MS }), path, ref);
  }

  async text(side: GitSide, path: string): Promise<GitText> {
    const [before, after] = await this.#sides(side, path);
    if (before === "large" || after === "large") return { omitted: "large" };
    if ([before, after].some((bytes) => bytes && isBinary(bytes))) return { omitted: "binary" };
    const text = { oldText: before?.toString() ?? null, newText: after?.toString() ?? null };
    // As JSON a control character takes six bytes, and an answer over 10 MB ends the connection.
    return Buffer.byteLength(JSON.stringify(text)) > 8 * MOST_BYTES ? { omitted: "large" } : text;
  }

  async #sides(side: GitSide, path: string) {
    if (side !== "uncommitted" && side !== "wholeBranch") {
      const [kind, commit = ""] = side.split(":");
      if (kind === "compare") return Promise.all(commit.split("..").map((one) => this.#blob(`${one}:${path}`)));
      const now = this.#blob(`${commit}:${path}`);
      return Promise.all([
        this.#blob(`${commit}^1:${path}`),
        kind === "stash" ? now.then((found) => found ?? this.#blob(`${commit}^3:${path}`)) : now,
      ]);
    }
    if (!this.#bases[side]) await this.status();
    const base = this.#bases[side];
    if (!base) throw new Error("There is nothing to compare this branch with");
    return Promise.all([this.#blob(`${base}:${path}`), readWorking(join(this.#top, path))]);
  }

  /** Commits these files, whatever else is staged. */
  commit({ message, paths, parts = [], amend, on }: GitCommitOf): Promise<void> {
    return this.#change(() =>
      this.#withIndex(async ({ commit, branch, untracked }, env, folder) => {
        refuseOther(on, branch);
        // Or it would be another one that is replaced: an agent makes some too.
        if (amend !== undefined && amend !== commit) throw new Error("There is a newer commit by now");
        if (amend !== undefined) await this.#refuseCutOff([amend]);
        if (parts.length > 0 && !commit) throw new Error("A new file can only be committed as a whole");
        // Git would not know that this is not all of a merge.
        if (parts.length > 0) await this.#refuseUnderWay();
        const base = commit ?? (await this.#nothing());
        if (paths && (await this.#ending())) {
          const merged = await this.#names(["diff", "--name-only", "--no-renames", "--cached", base, "--"]);
          if (merged.some((path) => !paths.includes(path)))
            throw new Error("This ends a merge. Everything that is staged has to be in it");
        }
        const all = await this.#stage(base, paths, untracked, env);
        if (commit) await this.#stageParts(commit, parts, env, folder);
        const how = ["commit", `--message=${message}`, ...(amend === undefined ? [] : ["--amend"])];
        // An agent's own is made without the lock while its hooks are running.
        const late = new Error("There is a newer commit by now. Nothing was committed");
        if ((await this.#lastCommit()) !== commit) throw late;
        const said = await this.#line(how, { env, timeout: LONG_MS }).catch(async (error: Error) => {
          if ((await this.#lastCommit()) === commit) throw error;
          // Git was stopped in a hook that comes after it.
          if (await this.#isMade(commit, amend !== undefined, env)) return "";
          throw late;
        });
        if (!(await this.#isAfter(commit, amend !== undefined, said))) throw late;
        return { unstaged: [...all, ...parts.map(({ path }) => path)] };
      }),
    );
  }

  #lastCommit(): Promise<string | null> {
    return this.#line(["rev-parse", "--verify", "--quiet", "HEAD"]).catch(() => null);
  }

  /**
   * The commit just made has all of the one that it was made for. If another came between, this one would take back what
   * that has changed, so it goes again. `said`: what Git calls it, for a hook may have made more after it.
   */
  async #isAfter(commit: string | null, amended: boolean, said: string): Promise<boolean> {
    const [, short = "HEAD"] = /^\[.*? ([\da-f]{4,})\]/m.exec(said) ?? [];
    const [made = "", parent = null] = await this.#lines(["rev-parse", short, `${short}^@`]);
    const before = async () => {
      const all = await this.#lines(["log", "--walk-reflogs", "--max-count=50", "--format=%H", "HEAD", "--"]);
      // Where it came to be: a hook may have gone elsewhere since, and back.
      return all.includes(made) ? all[all.lastIndexOf(made) + 1] : undefined;
    };
    const was = amended ? ((await before().catch(() => undefined)) ?? commit) : parent;
    if (was === commit || was === null) return true;
    // The log lacks what was written without it, and what was made again just as it was: it says one from further back.
    if (amended && commit && (await this.#isIn(was, commit))) return true;
    // Where there is more on it by now, it stays.
    return this.#git(["update-ref", "-m", "commit: there was another one", "HEAD", was, made]).then(
      () => false,
      () => true,
    );
  }

  /** This commit comes before the other, or is it. */
  #isIn(one: string, other: string): Promise<boolean> {
    return this.#git(["merge-base", "--is-ancestor", one, other]).then(
      () => true,
      () => false,
    );
  }

  /** The last commit is the one that was to be made of this index. */
  async #isMade(commit: string | null, amended: boolean, env: Record<string, string>): Promise<boolean> {
    const parents = (of: string) => this.#line(["rev-parse", `${of}^@`]);
    const [tree, made, on, was] = await Promise.all([
      this.#line(["write-tree"], { env }),
      this.#line(["rev-parse", "HEAD^{tree}"]),
      parents("HEAD"),
      amended && commit ? parents(commit) : (commit ?? ""),
    ]);
    return tree === made && (amended ? on === was : (on.split("\n")[0] ?? "") === was);
  }

  /** Puts these files aside, new ones too, and takes them back to the last commit. Null: everything. */
  stash(message: string, paths: string[] | null, parts: GitPart[] = []): Promise<void> {
    return this.#change(async () => {
      const { commit, conflicts } = await this.#head();
      if (!commit) throw new Error("There is no commit yet to go back to");
      if (conflicts.size > 0) throw new Error("There are conflicts to resolve first");
      // Git would forget that there is one.
      await this.#refuseUnderWay();
      if (parts.length > 0) return this.#stashParts(message, paths ?? [], parts);
      const how = ["stash", "push", "--quiet", ...(message ? [`--message=${message}`] : [])];
      const last = () => this.#line(["rev-parse", "--verify", "--quiet", "refs/stash"]).catch(() => "");
      const before = await last();
      const put = (args: string[], options?: { env: Record<string, string>; input: string }) =>
        this.#git(args, { ...options, timeout: LONG_MS }).catch(async (error: Error) => {
          throw (await last()) === before ? error : new Error(`${error.message}. ${STASH_MADE}`);
        });
      if (paths === null) {
        await this.#forgetIntents();
        // Git cleans up after itself with a pattern, and would leave the new files here as well.
        await put(["--no-literal-pathspecs", ...how, "--include-untracked"]);
        return;
      }
      await this.#withIndex(async (_, env) => {
        // Git would put along whatever else is staged. `--all`: also one that is ignored, but was added.
        await put([...how, "--all", ...FROM_INPUT], { env, input: paths.join("\0") });
        if ((await last()) === before) throw new Error("These files are as in the last commit. Nothing was stashed");
        return { unstaged: paths };
      });
    });
  }

  /** Brings the changes of a stash back, all of them or none. `drop`: then it has done its work. */
  unstash(hash: string, drop: boolean): Promise<void> {
    return this.#change(async () => {
      await this.#refuseUnderWay();
      await this.#stashAt(hash);
      const [base = "", , untrackedThen] = await this.#lines(["rev-parse", `${hash}^@`]);
      const [touched, added, gone, others] = await Promise.all([
        this.#names(["diff", "--name-only", "--no-renames", base, hash, "--"]),
        this.#names(["diff", "--name-only", "--no-renames", "--diff-filter=A", base, hash, "--"]),
        this.#names(["diff", "--name-only", "--no-renames", "--diff-filter=D", base, hash, "--"]),
        untrackedThen === undefined ? [] : this.#names(["ls-tree", "-r", "--name-only", untrackedThen]),
      ]);
      // Git finds these only when some of the files are back already, or writes over them.
      const fresh = [...added, ...others];
      const there = new Set(await inTheWay(this.#run, this.#top, fresh));
      for (const path of fresh) if ((await this.#at(path))?.isDirectory() === false) there.add(path);
      if (there.size > 0) throw new Error(`${filesOf(there.size)} would be overwritten. Nothing was brought back`);
      await this.#withIndex(async ({ commit, untracked }, env, folder) => {
        // `git stash apply` takes no file that was changed here too, which one has that was put aside in part.
        await this.#stage(commit ?? (await this.#nothing()), touched, untracked, env);
        const now = await this.#line(["write-tree"], { env });
        const merged = await mergedTree(this.#run, now, base, hash);
        const then =
          untrackedThen === undefined ? merged : await this.#together(merged, untrackedThen, join(folder, "then"));
        await bring(this.#run, this.#top, now, then, env, folder, true);
        // Or nobody would see those that Git ignores, nor that one is gone where a sparse checkout has none.
        return { added, gone };
      });
      if (drop) await this.#dropStash(hash);
    });
  }

  /** As `git stash` does it, but with some files only in part, which that has to be told by hand. */
  #stashParts(message: string, paths: string[], parts: GitPart[]): Promise<void> {
    return this.#withIndex(async ({ commit, branch, untracked }, env, folder) => {
      if (!commit) throw new Error("There is no commit yet to go back to");
      const partly = parts.map(({ path }) => path);
      const last = await this.#line(["log", "--max-count=1", "--no-show-signature", "--format=%h %s", commit, "--"]);
      const on = branch ?? "(no branch)";
      const rests = await Promise.all(parts.map((part) => this.#restOf(commit, part)));
      await this.#stage(commit, paths, untracked, env);
      const whole = await this.#line(["write-tree"], { env });
      await this.#stageParts(commit, parts, env, folder);
      const tree = await this.#line(["write-tree"], { env });
      const make = (what: string, called: string, ...others: string[]) =>
        this.#line(["commit-tree", what, ...[commit, ...others].flatMap((one) => ["-p", one]), "-m", called]);
      const name = message ? `On ${on}: ${message}` : `WIP on ${on}: ${last}`;
      const stash = await make(tree, name, await make(`${commit}^{tree}`, `index on ${on}: ${last}`));
      // For Git two changes meet when no line is between them. Then it could not bring this one back beside the other.
      const beside = { GIT_INDEX_FILE: join(folder, "beside") };
      await this.#git(["read-tree", commit], { env: beside });
      await this.#stageFiles(
        parts.map(({ path }, i) => ({ path, bytes: rests[i]!, mode: 0o644 })),
        beside,
        join(folder, "rests"),
      );
      await mergedTree(this.#run, await this.#line(["write-tree"], { env: beside }), commit, stash).catch(
        (error: Error) => {
          if (!error.message.startsWith(CONFLICTS)) throw error;
          throw new Error(
            "These lines are next to changes that stay. Take those too, or Git could not bring them back",
          );
        },
      );
      await this.#git(["read-tree", "-i", "-m", whole], { env });
      await canBring(this.#run, whole, commit, env);
      await this.#git(["stash", "store", "--quiet", `--message=${name}`, stash]);
      try {
        await bring(this.#run, this.#top, whole, commit, env, folder);
        for (const [i, { path, version }] of parts.entries()) {
          if (versionOf(commit, await this.#at(path)) !== version) throw new Error(`${path} has changed meanwhile`);
          await rewrite(join(this.#top, path), rests[i]!);
        }
      } catch (error) {
        // It is the only place that has all of it, if files could not be written back.
        throw new Error(`${(error as Error).message}. ${STASH_MADE}`);
      }
      return { unstaged: [...paths, ...partly] };
    });
  }

  dropStash(hash: string): Promise<void> {
    return this.#change(() => this.#dropStash(hash));
  }

  /** `asOwn`: to one of its own name, which it follows from then on, whatever it follows now. */
  push(on?: string | null, asOwn = false): Promise<void> {
    return this.#change(async () => {
      const { branch, upstream, distance } = await this.#head();
      refuseOther(on, branch);
      if (!branch) throw new Error("There is no branch to push");
      const follows = await this.#line(["for-each-ref", "--format=%(upstream:remotename)", `refs/heads/${branch}`]);
      const remote = asOwn && follows && follows !== "." ? follows : await this.#remote();
      // In full: a name that starts with a plus would be an order to overwrite. `simple`: never to a branch of another name, whatever the person's settings say.
      const where = distance && !asOwn ? [] : ["--set-upstream", remote, `refs/heads/${branch}:refs/heads/${branch}`];
      const how = ["-c", "push.default=simple", "push", ...where];
      await this.#git(how, { timeout: LONG_MS, env: IN_ENGLISH }).catch((error: Error) => {
        throw /^The upstream branch .* does not match/.test(error.message) ? new Error(`${FOLLOWS}${upstream}`) : error;
      });
    });
  }

  /** The one that gets what has not been anywhere yet. */
  async #remote(): Promise<string> {
    const remotes = await this.#lines(["remote"]);
    const remote = remotes.includes("origin") ? "origin" : remotes[0];
    if (!remote) throw new Error("There is nowhere to push this to");
    return remote;
  }

  /** Pushes in place of what the remote has, as after an amend. Not if commits would go that were never here. */
  forcePush(on?: string | null): Promise<void> {
    return this.#change(async () => {
      const { branch } = await this.#head();
      refuseOther(on, branch);
      const follows = ["for-each-ref", "--format=%(upstream:remotename) %(upstream:remoteref)", `refs/heads/${branch}`];
      const [remote = "", there] = branch ? (await this.#line(follows)).split(" ") : [];
      if (!remote || remote === "." || there !== `refs/heads/${branch}`)
        throw new Error("This branch follows none of its name on a remote");
      // The first alone only asks that nobody has pushed since the last fetch, and would replace what that brought.
      const unless = ["--force-with-lease", "--force-if-includes"];
      try {
        await this.#git(["push", ...unless, remote, `${there}:${there}`], { timeout: LONG_MS, env: IN_ENGLISH });
      } catch (error) {
        if (!/\((stale info|remote ref updated since checkout)\)/.test((error as Error).message)) throw error;
        throw new Error(`${remote}/${branch} has commits that were never here. Nothing was pushed`);
      }
    });
  }

  pull(): Promise<void> {
    return this.#change(async () => {
      await this.#git(["fetch"], { timeout: LONG_MS });
      const { branch, upstream, distance } = await this.#head();
      if (distance && distance.ahead > 0 && distance.behind > 0)
        throw new Error(`${branch} and ${upstream} ${BOTH_NEW}`);
      const to = await this.#line(["rev-parse", "@{upstream}"]);
      await this.#wholly(to, () =>
        this.#git([...NO_AUTOSTASH, "merge", "--ff-only", "--no-overwrite-ignore", "@{upstream}"], {
          timeout: LONG_MS,
        }),
      );
    });
  }

  /** Asks the remotes what is new there. Nothing here changes. */
  fetch(): Promise<void> {
    return this.#change(() => this.#git(["fetch", "--all"], { timeout: LONG_MS }));
  }

  /**
   * `from`: where a new one starts, if not here. It follows no other branch: it would be pushed there. `sure`: also if
   * commits are on no branch after it.
   */
  switchTo(branch: string, create: boolean, from?: string, sure = false): Promise<void> {
    const how = create
      ? ["--create", branch, "--no-track", ...(from === undefined ? [] : [from])]
      : ["--no-guess", branch];
    return this.#change(async () => {
      if (!sure && !(create && from === undefined)) await this.#refuseToLeave(from);
      await this.#switch(how);
    });
  }

  /** Goes to a remote's branch, such as `origin/main`: to the one of its name here, or to a new one that follows it. */
  switchToRemote(branch: string, sure = false): Promise<void> {
    return this.#change(async () => {
      if (!sure) await this.#refuseToLeave();
      const remote = (await this.#lines(["remote"])).find((name) => branch.startsWith(`${name}/`));
      if (remote === undefined) throw new Error("No remote has this branch");
      const name = branch.slice(remote.length + 1);
      const here = await this.#line(["rev-parse", "--verify", "--quiet", `refs/heads/${name}`]).catch(() => undefined);
      const how = here ? ["--no-guess", name] : ["--create", name, "--track", `refs/remotes/${branch}`];
      await this.#switch(how);
    });
  }

  /** Commits made while no branch is checked out: nobody finds them after that. `to`: where it goes, if not to a branch. */
  async #refuseToLeave(to?: string): Promise<void> {
    const { commit, branch } = await this.#head();
    // While a rebase waits Git goes nowhere, and says so.
    if (!commit || branch !== null || (await this.#waits())) return;
    const others = ["--branches", "--remotes", "--tags", ...(to === undefined ? [] : [to])];
    const count = Number(await this.#line(["rev-list", "--count", commit, "--not", ...others]));
    if (count > 0) throw new Error(`${LEAVES}${count} ${count === 1 ? "commit" : "commits"} on no branch`);
  }

  /** Only one whose commits are all somewhere else: Git refuses any other. */
  deleteBranch(branch: string): Promise<void> {
    return this.#change(() => this.#git(["branch", "--delete", "--", branch]));
  }

  /** The remote keeps the old name. */
  renameBranch(from: string, to: string): Promise<void> {
    return this.#change(async () => {
      const names = await this.#lines(["for-each-ref", "--format=%(refname)", "refs/heads"]);
      // Where the disk does not tell them apart, Git takes the branch itself for another one of that name.
      const isItself = from.toLowerCase() === to.toLowerCase() && !names.includes(`refs/heads/${to}`);
      await this.#git(["branch", isItself ? "-M" : "-m", "--", from, to]);
      const follows = await this.#line(["for-each-ref", "--format=%(upstream:remoteref)", `refs/heads/${to}`]);
      // Git would refuse each push, for the names are not the same any more. So it is pushed as a new one.
      if (follows === `refs/heads/${from}`) await this.#git(["branch", "--unset-upstream", "--", to]);
    });
  }

  /** A name alone, also for who has Git sign: that is for tags with a message. */
  tag(name: string, hash: string): Promise<void> {
    return this.#change(() => this.#git(["tag", "--no-sign", "--", name, hash]));
  }

  /** Here. A remote that has it keeps it. */
  deleteTag(name: string): Promise<void> {
    return this.#change(() => this.#git(["tag", "--delete", "--", name]));
  }

  pushTag(name: string): Promise<void> {
    return this.#change(async () => {
      const tag = `refs/tags/${name}`;
      await this.#git(["push", await this.#remote(), `${tag}:${tag}`], { timeout: LONG_MS });
    });
  }

  /** Brings the commits of a branch, given in full, into the one that is checked out. */
  merge(ref: string, stays = false, on?: string | null): Promise<void> {
    const [, kind, name] = /^refs\/(heads|remotes)\/(.+)$/.exec(ref) ?? [];
    return this.#apply("merge", stays, on, async () => {
      const [{ branch }, { main }, from] = await Promise.all([
        this.#head(),
        this.#readRefs(),
        this.#line(["merge-base", "HEAD", ref]).catch(() => this.#nothing()),
      ]);
      // As Git says it for a short name, which could also be a tag's.
      const what = `Merge ${kind === "remotes" ? "remote-tracking branch" : "branch"} '${name}'`;
      const message = `${what}${branch && branch !== main?.name ? ` into ${branch}` : ""}`;
      return { from, to: ref, args: ["--no-edit", `--message=${message}`, ref] };
    });
  }

  /** Makes the change of a commit from elsewhere here too. */
  cherryPick(hash: string, stays = false, on?: string | null): Promise<void> {
    return this.#apply("cherry-pick", stays, on, async () => ({
      from: await this.#before(hash),
      to: hash,
      args: [hash],
    }));
  }

  /** A new commit that takes back this one. */
  revert(hash: string, stays = false, on?: string | null): Promise<void> {
    return this.#apply("revert", stays, on, async () => ({
      from: hash,
      to: await this.#before(hash),
      args: ["--no-edit", hash],
    }));
  }

  /** Makes the commits of this branch again, on another branch that is given in full. */
  rebase(ref: string, on?: string | null): Promise<Moved> {
    return this.#rewrite(on, async (head) => {
      const onto = await this.#line(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
      if ((await this.#line(["merge-base", "HEAD", onto]).catch(() => "")) === onto)
        throw new Error("This branch has all of that one already");
      // As Git does it: without merges, and without what the other branch has too under another name.
      const how = ["--reverse", "--topo-order", "--no-merges", "--cherry-mark", "--right-only"];
      const own = await this.#lines(["rev-list", ...how, `${onto}...${head}`]);
      const steps = own.map((said) => ({ hash: said.slice(1), isThere: said.startsWith("=") }));
      await this.#refuseCutOff(steps.map(({ hash }) => hash));
      return { onto, steps };
    });
  }

  /** The same by Git itself, which goes on from one conflict to the next as they are resolved. */
  rebaseByHand(ref: string, on?: string | null): Promise<void> {
    return this.#change(async () => {
      await this.#refuseUnderWay();
      refuseOther(on, (await this.#head()).branch);
      await this.#refuseToOverwrite("HEAD", ref);
      // One of the commits on the way may add what a later one has deleted.
      await this.#refuseInTheWay(
        await this.#names(["log", "--format=", "--name-only", "--no-renames", `${ref}..HEAD`, "--"]),
      );
      await this.#untilConflict(["rebase", "--merge", "--no-autostash", ref]);
    });
  }

  /**
   * Goes on with what waits here, once nothing is in conflict; or takes all of it back. Git then takes back other
   * changes as well, which only somebody who is `sure` can want.
   */
  goOn(how: "continue" | "abort", sure = false): Promise<void> {
    return this.#change(async () => {
      const { branch, conflicts } = await this.#head();
      const { what } = (await this.#underWay(branch)) ?? {};
      if (!what) throw new Error("Nothing waits here any more");
      if (how === "abort") {
        const since = what === "rebase" ? [] : await this.#changedSince(conflicts);
        const others = sure
          ? []
          : [...(await this.#commitsSince(what)), ...new Set([...(await this.#othersThan(what, conflicts)), ...since])];
        if (others.length > 0) throw new Error(`${TAKES_ALONG}${listOf(others)}`);
        await this.#forgetIntents();
        // Git leaves everything as it is because of these, unless they are staged.
        await this.#stageAgain(since);
        return void (await this.#git([what, "--abort"], { timeout: LONG_MS }));
      }
      if (conflicts.size > 0) throw new Error("There are conflicts to resolve first");
      const changed = await this.#names(["diff", "--name-only", "--no-renames", "--ignore-submodules=all", "--"]);
      // Where ours was chosen nothing is staged, but Git remembers that there was a conflict.
      const were = await this.#names(["ls-files", "--resolve-undo"]);
      const ofIt = new Set([
        ...(await this.#changedSince(conflicts)),
        ...were.map((line) => line.slice(line.indexOf("\t") + 1)),
      ]);
      if (what === "rebase") {
        if (await asksForMessage(this.#folder))
          throw new Error("A commit of this rebase is to get another message. Go on in a terminal");
        const others = changed.filter((path) => !ofIt.has(path));
        if (others.length > 0)
          throw new Error(`Git goes on only when nothing else is changed here, such as ${listOf(others)}`);
      }
      // As the page shows them. Git would take them as they were when they were resolved.
      await this.#stageAgain(changed.filter((path) => ofIt.has(path)));
      // What was resolved may be as it was before: then there is no commit to make of it.
      const comesToNothing = async () =>
        what !== "merge" &&
        what !== "rebase" &&
        (await this.#isUnderWay(HEADS[what])) &&
        (await this.#names(["diff", "--cached", "--name-only", "HEAD", "--"])).length === 0;
      for (let skips = await comesToNothing(); ; skips = true) {
        const at = await this.#headOf(what);
        try {
          return await this.#untilConflict([what, skips ? "--skip" : "--continue"]);
        } catch (error) {
          // One of the next may come to nothing as well. If it is still the same, there is something else.
          if ((await this.#headOf(what)) === at || !(await comesToNothing())) throw error;
        }
      }
    });
  }

  /** The commit that waits here. */
  #headOf(what: keyof typeof HEADS | "rebase"): Promise<string | undefined> {
    const name = what === "rebase" ? "REBASE_HEAD" : HEADS[what];
    return this.#line(["rev-parse", "--verify", "--quiet", name]).catch(() => undefined);
  }

  /** What is staged, as a file is once it is resolved, and has changed again since. */
  async #changedSince(conflicts: Set<string>): Promise<string[]> {
    const how = ["--name-only", "--no-renames", "--ignore-submodules=all"];
    const [staged, changed] = await Promise.all([
      this.#names(["diff", ...how, "--cached", "HEAD", "--"]),
      this.#names(["diff", ...how, "--"]),
    ]);
    return changed.filter((path) => staged.includes(path) && !conflicts.has(path));
  }

  async #stageAgain(paths: string[]): Promise<void> {
    if (paths.length > 0)
      await this.#git(["update-index", "-z", "--add", "--remove", "--stdin"], {
        input: paths.join("\0"),
        timeout: LONG_MS,
      });
  }

  /** What Git would take back with it that is not of it: somebody has changed that while it waits. */
  async #othersThan(what: keyof typeof HEADS | "rebase", conflicts: Set<string>): Promise<string[]> {
    // A rebase ends with all files as in a commit, the others only with those that are staged.
    const how = ["--name-only", "--no-renames", "--ignore-submodules=all", ...(what === "rebase" ? [] : ["--cached"])];
    const theirs = await this.#headOf(what);
    const after = async (theirs: string) => {
      const before = what === "merge" ? this.#line(["merge-base", "HEAD", theirs]) : this.#before(theirs);
      const from = await before.catch(() => this.#nothing());
      return what === "revert" ? treeAfter(this.#run, theirs, from) : treeAfter(this.#run, from, theirs);
    };
    // An older Git cannot say how the files were when it stopped. Then all that is not as in the commit is named.
    const then = theirs === undefined ? undefined : await after(theirs).catch(() => undefined);
    const own = new Set([...conflicts, ...(then?.conflicts ?? [])]);
    const goal = (await readStart(this.#folder)) ?? "HEAD";
    const gone = ["--name-only", "--no-renames", "--ignore-submodules=all", "--cached", "--diff-filter=D"];
    const [changed, since, back] = await Promise.all([
      this.#names(["diff", ...how, "HEAD", "--"]),
      then && this.#names(["diff", ...how, then.tree, "--"]),
      // They come back, also where there is one by now that Git does not know.
      this.#names(["diff", ...gone, goal, "--"]),
    ]);
    const isSince = new Set(since ?? changed);
    return [
      ...changed.filter((path) => isSince.has(path) && !own.has(path)),
      ...(await inTheWay(this.#run, this.#top, back)),
      ...(what === "rebase" ? await this.#hidden() : []),
    ];
  }

  /** Commits that somebody has made while a rebase waits: they are on no branch after it was taken back. */
  async #commitsSince(what: keyof typeof HEADS | "rebase"): Promise<string[]> {
    if (what !== "rebase") return [];
    const all = await this.#lines(["log", "--walk-reflogs", "--max-count=200", "--format=%H %gs", "HEAD", "--"]);
    const isOfIt = (line: string) => /^\w+ (rebase|pull)\b/.test(line);
    const start = all.findIndex((line) => isOfIt(line) && line.includes("(start)"));
    // An older Git does not say where it began. Then it is what came after its last step.
    const since = all.slice(0, Math.max(0, start === -1 ? all.findIndex(isOfIt) : start));
    const made = since.filter((line) => !isOfIt(line) && !/^\w+ (checkout|reset):/.test(line));
    if (made.length === 0) return [];
    const hashes = made.map((line) => line.split(" ")[0]!).toReversed();
    const subjects = await this.#lines(["log", "--no-walk=unsorted", "--format=%s", ...hashes, "--"]);
    return [...new Set(subjects)].map((subject) => `“${subject}”`);
  }

  /** New files that somebody has said will be added: Git refuses to stash those or to take a merge back. It forgets that. */
  async #forgetIntents(): Promise<void> {
    const meant = await this.#names(["diff", "--name-only", "--no-renames", "--diff-filter=A", "--"]);
    if (meant.length > 0)
      await this.#git(["update-index", "-z", "--force-remove", "--stdin"], { input: meant.join("\0") });
  }

  /** Files that Git was told not to look at, and which are not as it has them. */
  async #hidden(): Promise<string[]> {
    const listed = (await this.#names(["ls-files", "-v", "--stage"])).filter((line) => /^[a-z] /.test(line));
    const named = await Promise.all(
      listed.map(async (line) => {
        const path = line.slice(line.indexOf("\t") + 1);
        const now = await this.#line(["hash-object", "--", path]).catch(() => undefined);
        return now === undefined || now === line.split(" ")[2] ? [] : [path];
      }),
    );
    return named.flat();
  }

  /** That it stops at a conflict is no failure. */
  async #untilConflict(args: string[]): Promise<void> {
    try {
      await this.#git(args, { timeout: LONG_MS, env: { LC_ALL: "C" } });
    } catch (error) {
      if ((await this.#head()).conflicts.size === 0 && !isRemembered(error)) throw error;
    }
  }

  /** What there is to choose from in a file that Git could not merge. */
  async conflict(path: string): Promise<GitConflict> {
    const [{ commit }, stages, size] = await Promise.all([this.#head(), this.#stagesOf(path), this.#markSize(path)]);
    if (stages.size === 0) throw new Error(`${path} is not in conflict any more`);
    // First when it was written: then nobody can choose in another text than this one.
    const at = await this.#at(path);
    const file = await readWorking(join(this.#top, path));
    const version = versionOf(commit ?? (await this.#nothing()), at);
    const there = { ours: stages.has(2), theirs: stages.has(3) };
    const whole = { version, names: null, there };
    if (!at?.isFile() || !Buffer.isBuffer(file) || isBinary(file)) return whole;
    const { ours, theirs, names, lengths, unsure } = versionsOf(file, size);
    const both = { version, names, ours: ours.toString(), theirs: theirs.toString() };
    if (!there.ours || !there.theirs)
      // Each side has given it another name, and this is one of the two: Git has put what both changed into it.
      return names && !unsure && !stages.has(1) ? both : whole;
    // Git was told not to merge it, or could not, and left ours.
    if (!names) return (await this.#line(["hash-object", "--", path])) === stages.get(2)?.name ? whole : both;
    const versions = await Promise.all([...stages.values()].map(({ name }) => this.#blob(name)));
    return unsure || versions.some((text) => Buffer.isBuffer(text) && hasMarks(text, lengths)) ? whole : both;
  }

  /** Ends a file's conflict. `version`: that of the file in which the person has chosen. */
  resolve(path: string, version: string, take: GitTake): Promise<void> {
    return this.#change(async () => {
      const [{ commit }, size, nothing] = await Promise.all([this.#head(), this.#markSize(path), this.#nothing()]);
      const refuseLate = async () => {
        if (versionOf(commit ?? nothing, await this.#at(path)) !== version)
          throw new Error(`${path} has changed meanwhile`);
      };
      await this.#editIndex(async (env) => {
        const stages = await this.#stagesOf(path);
        if (stages.size === 0) throw new Error(`${path} is not in conflict any more`);
        if ([...stages.values()].some(({ mode }) => mode === SUBMODULE))
          throw new Error(`${path} is another repository. Choose its commit in a terminal`);
        const stage = () =>
          this.#git(["update-index", "-z", "--add", "--remove", "--stdin"], { env, input: path, timeout: LONG_MS });
        if (take === "ours" || take === "theirs") {
          await refuseLate();
          if (!stages.has(take === "ours" ? 2 : 3)) return this.#git(["rm", "--quiet", "--force", "--", path], { env });
          // There is only this one, and somebody may have gone on with it.
          if (!(stages.has(2) && stages.has(3)) && (await this.#at(path))?.isFile()) {
            const file = await readWorking(join(this.#top, path));
            if (!stages.has(1) && Buffer.isBuffer(file) && versionsOf(file, size).names)
              throw new Error(`There are places in ${path} to choose first`);
            return stage();
          }
          await this.#git(["checkout", `--${take}`, "--", path], { env, timeout: LONG_MS });
          return stage();
        }
        const file = await readWorking(join(this.#top, path));
        await refuseLate();
        if (!Buffer.isBuffer(file)) throw new Error(`${path} can only be taken as a whole`);
        const { ours, theirs, names, atEnd } = versionsOf(file, size);
        if (!names) return stage();
        const taken = take === "ourPlaces" ? ours : take === "theirPlaces" ? theirs : withBlocks(ours, theirs, take);
        const sides = [
          { version: ours, from: take === "theirPlaces" ? undefined : stages.get(2) },
          { version: theirs, from: take === "ourPlaces" ? undefined : stages.get(3) },
        ].flatMap(({ version, from }) => (from && atEnd ? [{ version, name: from.name }] : []));
        const blobs = await Promise.all(sides.map(({ name }) => this.#git(["cat-file", "blob", name])));
        const chosen = asItEnded(
          taken,
          sides.map(({ version }, i) => ({ version, blob: blobs[i]! })),
        );
        await refuseLate();
        await rewrite(join(this.#top, path), chosen);
        // There were conflicts in one of the versions: they are next.
        if (versionsOf(chosen, size).names) return;
        await stage().catch(async (error: Error) => {
          await rewrite(join(this.#top, path), file);
          throw error;
        });
      });
    });
  }

  /** Which versions Git has of a file in conflict: 1 what both began with, 2 ours, 3 theirs. */
  async #stagesOf(path: string): Promise<Map<number, { mode: string; name: string }>> {
    // `100644 <name> 2` and a tab before each path. A folder of that name has files in conflict, not itself.
    const listed = await this.#names(["ls-files", "--unmerged", "--", path]);
    const own = listed.filter((line) => line.slice(line.indexOf("\t") + 1) === path);
    return new Map(
      own.map((line) => {
        const [mode = "", name = "", stage] = line.slice(0, line.indexOf("\t")).split(" ");
        return [Number(stage), { mode, name }];
      }),
    );
  }

  /** How long Git's marks are at least in a file. */
  async #markSize(path: string): Promise<number> {
    const [, , size] = await this.#names(["check-attr", "conflict-marker-size", "--", path]);
    return Number(size) || MARK_SIZE;
  }

  /** Changes the folder's index as Git does: nobody else can meanwhile, and it stays as it was when this fails. */
  #editIndex(work: (env: Record<string, string>) => Promise<unknown>): Promise<void> {
    const index = join(this.#folder, "index");
    return holdIndex(index, async (replace) => {
      const folder = await mkdtemp(join(tmpdir(), "veynode-git-"));
      try {
        const env = { GIT_INDEX_FILE: join(folder, "index") };
        await copyIndex(index, env.GIT_INDEX_FILE);
        await work(env);
        await replace(env.GIT_INDEX_FILE);
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    });
  }

  /** Takes a commit out of this branch, or gives it another message: alone, or as one with the commit before it. */
  edit(hash: string, how: "drop" | "reword" | "squash", message: string, on?: string | null): Promise<Moved> {
    return this.#rewrite(on, async (head) => {
      const isHere = this.#git(["merge-base", "--is-ancestor", hash, head]);
      await isHere.catch(() => Promise.reject(new Error("This commit is not on this branch")));
      const later = await this.#lines(["rev-list", "--parents", "--reverse", "--topo-order", `${hash}..${head}`]);
      if (later.some((line) => line.split(" ").length !== 2))
        throw new Error("There is a merge after this commit. Nothing was changed");
      const parentOf = (name: string) =>
        this.#line(["rev-parse", "--verify", "--quiet", `${name}^`]).catch(() => undefined);
      const parent = await parentOf(hash);
      await this.#refuseCutOff(how === "squash" && parent ? [hash, parent] : [hash]);
      const after = later.map((line) => ({ hash: line.split(" ")[0]! }));
      if (how === "drop") return { onto: parent, steps: after };
      if (how === "reword") return { onto: parent, steps: [{ hash, message }, ...after] };
      if (parent === undefined) throw new Error("There is no commit before this one");
      const steps = [{ hash: parent }, { hash, message, into: true }, ...after];
      return { onto: await parentOf(parent), steps };
    });
  }

  /**
   * Has this branch end at another commit, or where another one does that is given in full. `from`: where it ends now, as
   * the person saw it. `keeps`: the files stay as they are, and what was in the commits between is not committed any
   * more. What is not committed now always stays. `on`, here and above: the branch that the person saw, null for none.
   */
  reset(from: string, to: string, keeps: boolean, on?: string | null): Promise<Moved> {
    return this.#moving(on, async (commit, branch) => {
      if (commit !== from) throw new Error("There is a newer commit by now. Nothing was changed");
      const goal = await this.#line(["rev-parse", "--verify", "--quiet", `${to}^{commit}`]);
      await this.#moveTo(from, goal, branch, !keeps, "reset");
      return goal;
    });
  }

  /** `how`: which commits to make again, given the last one. Nothing is changed before all of them are made. */
  #rewrite(
    on: string | null | undefined,
    how: (head: string) => Promise<{ onto: string | undefined; steps: Step[] }>,
  ): Promise<Moved> {
    return this.#moving(on, async (commit, branch) => {
      const { onto, steps } = await how(commit);
      const last = await replay((args, options) => this.#git(args, { timeout: LONG_MS, ...options }), onto, steps);
      if (last === undefined) throw new Error("It is the only commit");
      await this.#moveTo(commit, last, branch, true, "rebase");
      return last;
    });
  }

  /** `work` is given the last commit and the branch, and says which commit is the last after it. */
  async #moving(
    on: string | null | undefined,
    work: (from: string, branch: string | null) => Promise<string>,
  ): Promise<Moved> {
    const moved = { from: "", to: "" };
    await this.#change(async () => {
      await this.#refuseUnderWay();
      const { commit, branch, conflicts } = await this.#head();
      if (!commit) throw new Error("There is no commit yet");
      if (conflicts.size > 0) throw new Error("There are conflicts to resolve first");
      refuseOther(on, branch);
      moved.from = commit;
      moved.to = await work(commit, branch);
    });
    return moved;
  }

  /** `files`: brings them there too, but for what is not committed. If that is in the way, nothing is changed. */
  async #moveTo(from: string, to: string, branch: string | null, files: boolean, why: string): Promise<void> {
    if (files) {
      const [between, mine] = await Promise.all([
        this.#names(["diff", "--name-only", "--no-renames", from, to, "--"]),
        // Git leaves the files of a submodule alone, so they are never at the commit that a branch has gone to.
        this.#names(["diff", "--name-only", "--no-renames", "--ignore-submodules=all", "HEAD", "--"]),
        this.#refuseToOverwrite(from, to),
      ]);
      await this.#refuseUncommitted(mine, between);
    }
    const index = join(this.#folder, "index");
    await holdIndex(index, async (replace) => {
      const folder = await mkdtemp(join(tmpdir(), "veynode-git-"));
      try {
        const env = { GIT_INDEX_FILE: join(folder, "index") };
        if (existsSync(index)) await copyIndex(index, env.GIT_INDEX_FILE);
        const go = (here: string, there: string) => bring(this.#run, this.#top, here, there, env, folder);
        // Not `read-tree`: that forgets which files a sparse checkout leaves out. With a path the branch stays where it is.
        await (files ? go(from, to) : this.#git(["reset", "--quiet", to, "--", "."], { env, timeout: LONG_MS }));
        try {
          // A new branch at the same commit needs no lock.
          const on = await this.#line(["symbolic-ref", "--quiet", "HEAD"]).catch(() => "");
          if (on !== (branch === null ? "" : `refs/heads/${branch}`)) throw new Error(OTHER_BRANCH);
          // Only if nobody has made a commit meanwhile.
          await this.#git(["update-ref", "-m", `${why}: moving to ${to}`, "HEAD", to, from]);
        } catch (error) {
          if (files) await go(to, from);
          if ((await this.#line(["rev-parse", "HEAD"])) === from) throw error;
          throw new Error("There is a newer commit by now. Nothing was changed");
        }
        // It fails when a file is another one than in the index, which is as it should be.
        await this.#git(["update-index", "-q", "--refresh"], { env, timeout: LONG_MS }).catch(() => undefined);
        await replace(env.GIT_INDEX_FILE);
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    });
  }

  /** `version`: that of the file which the person saw. */
  discard(path: string, version?: string): Promise<void> {
    return this.#change(async () => {
      // It would go back to one of the sides, which in a rebase is the other branch's.
      if ((await this.#stagesOf(path)).size > 0) throw new Error(`${path} is in conflict. Choose a side of it instead`);
      // To have the file back Git would delete all that is in the folder. Or it is another repository.
      if ((await this.#at(path))?.isDirectory()) throw new Error(`${path} is a folder now, with files of its own`);
      const { commit, untracked } = await this.#head();
      const named = await asOnDisk(this.#run);
      const all = [...(await this.#names(["ls-files"])), ...untracked];
      const other = all.find((one) => one !== path && named(one) === named(path));
      if (other !== undefined) throw new Error(`${path} is ${other} now`);
      if (version !== undefined && versionOf(commit ?? (await this.#nothing()), await this.#at(path)) !== version)
        throw new Error(`${path} has changed meanwhile`);
      if ((await this.#blob(`HEAD:${path}`)) !== null) {
        await this.#git(["restore", "--source=HEAD", "--staged", "--worktree", "--", path]);
        return;
      }
      await this.#git(["rm", "--cached", "--force", "--quiet", "--ignore-unmatch", "--", path]);
      await rm(join(this.#top, path), { force: true });
    });
  }

  #git(args: string[], options?: Parameters<typeof git>[2]): Promise<Buffer> {
    return git(this.#top, args, options);
  }

  /** The same, for others to use. */
  readonly #run: Run = (args, options) => this.#git(args, options);

  async #line(args: string[], options?: Parameters<typeof git>[2]): Promise<string> {
    return (await this.#git(args, options)).toString().trim();
  }

  /** Paths, as the command names them. */
  async #names([command = "", ...args]: string[]): Promise<string[]> {
    return (await this.#git([command, "-z", ...args])).toString().split("\0").filter(Boolean);
  }

  #at(path: string): Promise<Stats | undefined> {
    return lstat(join(this.#top, path)).catch(() => undefined);
  }

  async #lines(args: string[]): Promise<string[]> {
    return (await this.#line(args)).split("\n").filter(Boolean);
  }

  #change(work: () => Promise<unknown>): Promise<void> {
    const done = this.#last.then(work).then(() => undefined);
    this.#last = done.catch(() => undefined);
    return done;
  }

  /** Where a stash is by now: Git takes none by its hash, and each new one moves the others. */
  async #stashAt(hash: string): Promise<string> {
    const at = (await this.#lines(["stash", "list", "--format=%H"])).indexOf(hash);
    if (at === -1) throw new Error("This stash is gone");
    return `stash@{${at}}`;
  }

  /** Two trees with other files in one. `index`: a file for Git to do it in. */
  async #together(tree: string, others: string, index: string): Promise<string> {
    const env = { GIT_INDEX_FILE: index };
    await this.#git(["read-tree", tree], { env });
    const input = await this.#git(["ls-tree", "-r", "-z", others]);
    await this.#git(["update-index", "-z", "--index-info"], { env, input });
    return this.#line(["write-tree"], { env });
  }

  async #dropStash(hash: string): Promise<void> {
    for (;;) {
      const said = await this.#line(["stash", "drop", await this.#stashAt(hash)], { env: { LC_ALL: "C" } });
      const [, dropped = hash] = /\(([\da-f]{40,})\)$/.exec(said) ?? [];
      if (dropped === hash) return;
      // An agent has made one a moment ago, and that was in its place.
      const name = await this.#line(["log", "--max-count=1", "--no-show-signature", "--format=%s", dropped, "--"]);
      await this.#git(["stash", "store", "--quiet", `--message=${name}`, dropped]);
    }
  }

  /** Git would write over a file that it ignores. */
  #switch(how: string[]): Promise<unknown> {
    return this.#git(["switch", "--no-overwrite-ignore", ...how], { timeout: LONG_MS });
  }

  /**
   * Has Git work with another index than the folder's: one that is as the last commit, in a `folder` that goes again.
   * Nobody else can stage or commit until that is done. Then the folder's knows of the files that `work` names: that
   * nothing of them is staged, that they are new, or that they are gone also where a sparse checkout leaves them out.
   * When it fails, that stays as it was.
   */
  #withIndex(
    work: (
      head: Head,
      env: Record<string, string>,
      folder: string,
    ) => Promise<{ unstaged?: string[]; added?: string[]; gone?: string[] }>,
  ): Promise<void> {
    const index = join(this.#folder, "index");
    return holdIndex(index, async (replace) => {
      const head = await this.#head();
      if (head.conflicts.size > 0) throw new Error("There are conflicts to resolve first");
      const folder = await mkdtemp(join(tmpdir(), "veynode-git-"));
      const [own, after] = [join(folder, "index"), join(folder, "after")];
      try {
        const env = { GIT_INDEX_FILE: own };
        // With what it knows of the files that did not change, or Git would read all of them.
        if (existsSync(index)) await copyIndex(index, own);
        await this.#git(head.commit ? ["read-tree", "-i", "-m", "HEAD"] : ["read-tree", "--empty"], { env });
        const { unstaged = [], added = [], gone = [] } = await work(head, env, folder);
        if (unstaged.length + added.length + gone.length === 0) return;
        if (existsSync(index)) await copyIndex(index, after);
        const tell = (args: string[], paths: string[]) =>
          this.#git(args, { env: { GIT_INDEX_FILE: after }, input: paths.join("\0") });
        if (unstaged.length > 0) await this.#settle({ GIT_INDEX_FILE: after }, new Set(unstaged), head.commit);
        if (added.length > 0) await tell(["update-index", "-z", "--add", "--remove", "--stdin"], added);
        const known = async () =>
          (await this.#git(["ls-files", "-z", "-t"], { env: { GIT_INDEX_FILE: after } })).toString();
        const leftOut = new Set(gone.length > 0 ? (await known()).split("\0") : []);
        const hidden = gone.filter((path) => leftOut.has(`S ${path}`));
        if (hidden.length > 0) await tell(["update-index", "-z", "--no-skip-worktree", "--stdin"], hidden);
        await replace(after);
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    });
  }

  /**
   * Has an index say of these files what the last commit does. Not with `git reset`: that takes a name for all that is
   * under it. A hook may have put more into the commit since `before`: that too, unless another version is staged.
   */
  async #settle(env: Record<string, string>, paths: Set<string>, before: string | null): Promise<void> {
    const how = ["--raw", "--no-abbrev", "--no-renames", "-z"];
    const then = before ?? (await this.#nothing());
    const [staged, made] = await Promise.all([
      this.#git(["diff-index", "--cached", ...how, "HEAD", "--"], { env }),
      this.#git(["diff-tree", "-r", ...how, then, "HEAD", "--"]),
    ]);
    const were = new Map(readRaw(made).map(({ path, from }) => [path, from]));
    const input = readRaw(staged)
      .filter(({ path, to }) => paths.has(path) || were.get(path) === to)
      .map(({ path, from }) => `${from}\t${path}`);
    if (input.length === 0) return;
    await this.#git(["update-index", "-z", "--replace", "--index-info"], { env, input: input.join("\0") });
    // It fails when a file is another one than in the index, which is as it should be.
    await this.#git(["update-index", "-q", "--refresh"], { env, timeout: LONG_MS }).catch(() => undefined);
  }

  /**
   * These files as they are now, and which they are; null: all that are not as in `base`. Not with `git add`: that takes
   * a name for all that is under it, and leaves out what it ignores.
   */
  async #stage(
    base: string,
    paths: string[] | null,
    untracked: string[],
    env: Record<string, string>,
  ): Promise<string[]> {
    const said = await this.#names(["diff", "--name-status", "--no-renames", base, "--"]);
    const changed = said.filter((_, i) => i % 2 === 1);
    // Also one that Git is to forget though it is still there, and one with a folder in its place.
    const gone = new Set(changed.filter((_, i) => said[2 * i] === "D"));
    for (const path of untracked) gone.delete(path);
    const all = paths ?? [...new Set([...changed, ...untracked])];
    const [absent, listed] = await this.#leftOut(all);
    const update = (how: string[], some: string[]) =>
      some.length > 0 && this.#git(["update-index", "-z", ...how, "--stdin"], { env, input: some.join("\0") });
    await update(
      ["--force-remove"],
      all.filter((path) => gone.has(path)),
    );
    if (listed) await this.#git(["update-index", "-z", "--index-info"], { env, input: listed });
    // `--remove`: one that went a moment ago.
    await update(
      ["--add", "--remove", "--replace"],
      all.filter((path) => !gone.has(path) && !absent.has(path)),
    );
    return all;
  }

  /** Those of these files that a sparse checkout leaves out: only the folder's index says how they are. */
  async #leftOut(paths: string[]): Promise<[Set<string>, string]> {
    const there = await Promise.all(paths.map((path) => this.#at(path)));
    const absent = new Set(paths.filter((_, i) => !there[i]));
    if (absent.size === 0) return [absent, ""];
    // `S 100644 <name> 0`, a tab and the path.
    const listed = (await this.#names(["ls-files", "-t", "--stage"])).filter(
      (line) => line.startsWith("S ") && absent.has(line.slice(line.indexOf("\t") + 1)),
    );
    return [
      new Set(listed.map((line) => line.slice(line.indexOf("\t") + 1))),
      listed.map((line) => line.slice(2)).join("\0"),
    ];
  }

  /** Files with only some of their changes. */
  async #stageParts(commit: string, parts: GitPart[], env: Record<string, string>, folder: string): Promise<void> {
    const files = [];
    for (const part of parts) files.push({ path: part.path, ...(await this.#partly(commit, part)) });
    await this.#stageFiles(files, env, join(folder, "files"));
  }

  /** Files that are not so here. They are written to another folder, `top`, for Git to read them as it does all. */
  async #stageFiles(
    files: { path: string; bytes: Buffer; mode: number }[],
    env: Record<string, string>,
    top: string,
  ): Promise<void> {
    if (files.length === 0) return;
    for (const { path, bytes, mode } of files) {
      await mkdir(dirname(join(top, path)), { recursive: true });
      await writeFile(join(top, path), bytes, { mode });
    }
    await git(top, ["update-index", "-z", "--stdin"], {
      env: { ...env, GIT_DIR: this.#folder, GIT_WORK_TREE: top },
      input: files.map(({ path }) => path).join("\0"),
    });
  }

  /** What stays of a file here without these changes: other lines as Git writes them here, not as it keeps them. */
  async #restOf(commit: string, { path, blocks }: GitPart): Promise<Buffer> {
    const [[, before], after] = await Promise.all([this.#linesOf(commit, path), readWorking(join(this.#top, path))]);
    if (!Buffer.isBuffer(after)) throw new Error(`${path} ${ONLY_WHOLE}`);
    return withBlocks(
      after,
      before,
      blocks.map((block) => ({ old: block.new, new: block.old })),
    );
  }

  /**
   * A file of a commit as Git keeps it, and as Git writes it here: with other ends of its lines, or with what a filter
   * changes in some. One like that of LFS keeps something else in its place, of which no line is one of the file.
   */
  async #linesOf(commit: string, path: string): Promise<[Buffer, Buffer]> {
    const name = `${commit}:${path}`;
    const kept = await this.#blob(name);
    // LFS can be told to give this back as it is, though the file itself is here.
    if (Buffer.isBuffer(kept) && !kept.toString("latin1").startsWith(LFS_POINTER)) {
      const written = await this.#git(["cat-file", "--filters", name], { timeout: LONG_MS });
      const [there = [], here = []] = [kept, written].map((text) => text.toString("latin1").split(/\r?\n/));
      const same = there.filter((line, i) => line === here[i]);
      if (there.length === here.length && (same.length === there.length || same.some(Boolean))) return [kept, written];
    }
    throw new Error(`${path} ${ONLY_WHOLE}`);
  }

  async #partly(commit: string, { path, version, blocks }: GitPart) {
    const [[before], after, at, listed] = await Promise.all([
      this.#linesOf(commit, path),
      readWorking(join(this.#top, path)),
      this.#at(path),
      this.#git(["ls-tree", "-z", commit, "--", path]),
    ]);
    // Where the changes are is only true of the file they were read in.
    if (versionOf(commit, at) !== version) throw new Error(`${path} has changed meanwhile`);
    const [mode = ""] = listed.toString().split(" ");
    if (!Buffer.isBuffer(after) || !mode.startsWith("100") || !at?.isFile()) throw new Error(`${path} ${ONLY_WHOLE}`);
    return { bytes: withBlocks(before, after, blocks), mode: Number.parseInt(mode.slice(3), 8) };
  }

  #messageOf(commit: string): Promise<string> {
    return this.#once("message", commit, () =>
      this.#line(["log", "--max-count=1", "--no-show-signature", "--encoding=UTF-8", "--format=%B", commit, "--"]),
    );
  }

  /** `on`: all that the answer depends on. What failed is asked again. */
  #once<T>(what: string, on: string, ask: () => Promise<T>): Promise<T> {
    const known = this.#known.get(what);
    if (known?.on === on) return known.answer as Promise<T>;
    const answer = ask();
    this.#known.set(what, { on, answer });
    answer.catch(() => this.#known.get(what)?.answer === answer && this.#known.delete(what));
    return answer;
  }

  /** Another one when a file of Git's own has been written. */
  async #writtenAt(name: string): Promise<string> {
    const at = await lstat(join(this.#common, name)).catch(() => undefined);
    return at ? `${at.mtimeMs} ${at.size}` : "";
  }

  async #hasRemote(): Promise<boolean> {
    const ask = async () => (await this.#lines(["remote"])).length > 0;
    const settings = await readFile(join(this.#common, "config"), "utf8").catch(() => "");
    // Others may be in a file that is named there.
    return /^\s*\[include/im.test(settings) ? ask() : this.#once("remote", settings, ask);
  }

  /** All but the last are only in its log. */
  async #stashes(): Promise<GitStash[]> {
    const on = await Promise.all(STASHED_IN.map((name) => this.#writtenAt(name)));
    return this.#once("stashes", on.join(), () => readStashes(this.#run));
  }

  async #isUnderWay(name: string): Promise<boolean> {
    return (await readHead(this.#run, this.#folder, name)) !== "";
  }

  /** The next commit ends a merge, or something like it. */
  async #ending(): Promise<boolean> {
    return (await Promise.all(Object.values(HEADS).map((name) => this.#isUnderWay(name)))).includes(true);
  }

  /** It is the person's, and must not be taken back or ended with something else. */
  async #refuseUnderWay(): Promise<void> {
    if (await this.#waits()) throw new Error("A merge or a rebase is not finished in this folder");
  }

  async #waits(): Promise<boolean> {
    return [...REBASING, SEQUENCE].some((name) => existsSync(join(this.#folder, name))) || this.#ending();
  }

  async #underWay(branch: string | null) {
    return (await this.#waits()) ? readUnderWay(this.#run, this.#folder, branch) : null;
  }

  /** Git's name for what was there before a commit. */
  #before(hash: string): Promise<string> {
    return this.#line(["rev-parse", "--verify", "--quiet", `${hash}^`]).catch(() => this.#nothing());
  }

  /** Git would write over a file that it ignores, and delete it when all is taken back. */
  async #refuseToOverwrite(from: string, to: string): Promise<void> {
    const said = await this.#git(["diff", "--raw", "--no-renames", "--diff-filter=d", "-z", from, to, "--"]);
    // The files of a submodule are its own, and stay.
    const brought = readRaw(said).filter((file) => !file.to.startsWith(SUBMODULE));
    await this.#refuseInTheWay(brought.map(({ path }) => path));
  }

  async #refuseInTheWay(paths: string[]): Promise<void> {
    const { length } = await inTheWay(this.#run, this.#top, [...new Set(paths)]);
    if (length > 0) throw new Error(`${filesOf(length)} here would be overwritten. Nothing was changed`);
  }

  /** `mine`: what is not committed. `paths`: what would be another file after this. */
  async #refuseUncommitted(mine: Iterable<string>, paths: string[]): Promise<void> {
    const { length } = meeting([...mine], paths, await asOnDisk(this.#run));
    if (length > 0) throw new Error(`Commit or stash what you changed in ${filesOf(length)} first`);
  }

  /** In a clone with only the newest commits the oldest looks like the first of all. Made again it would be that. */
  async #refuseCutOff(commits: string[]): Promise<void> {
    const cut = (await readFile(join(this.#common, "shallow"), "utf8").catch(() => "")).split("\n");
    const found = commits.find((hash) => cut.includes(hash));
    if (found)
      throw new Error(`The commits before ${found.slice(0, 8)} are not here. Git gets them with fetch --unshallow`);
  }

  /**
   * All of it or nothing: what stops in the middle, at a conflict above all, is taken back, unless it `stays` for the
   * person to resolve that. `from` and `to`: what is brought here is the difference between them.
   */
  #apply(
    command: keyof typeof HEADS,
    stays: boolean,
    on: string | null | undefined,
    how: () => Promise<{ from: string; to: string; args: string[] }>,
  ): Promise<void> {
    return this.#change(async () => {
      await this.#refuseUnderWay();
      if (on !== undefined) refuseOther(on, (await this.#head()).branch);
      const { from, to, args } = await how();
      const then = await treeAfter(this.#run, from, to).catch(() => undefined);
      const after = then?.tree;
      // Git leaves such a file as it is here, and has it as in the last commit when all is taken back.
      const meets = then?.conflicts ?? (await this.#names(["diff", "--name-only", "--no-renames", from, to, "--"]));
      await this.#refuseUncommitted(await this.#notCommitted(), meets);
      await (after === undefined ? this.#refuseToOverwrite(from, to) : this.#refuseToOverwrite("HEAD", after));
      try {
        await this.#wholly(after, () =>
          this.#git([...NO_AUTOSTASH, command, ...args], { timeout: LONG_MS, env: { LC_ALL: "C" } }),
        );
      } catch (error) {
        if (!(await this.#isUnderWay(HEADS[command]))) throw error;
        const { size } = (await this.#head()).conflicts;
        const isConflict = size > 0 || isRemembered(error);
        if (stays && isConflict) return;
        await this.#git([command, "--abort"]);
        if (!isConflict && command === "cherry-pick" && /is now empty/.test((error as Error).message))
          throw new Error("This branch has the change already");
        if (!isConflict) throw error;
        throw new Error(`${CONFLICTS}${filesOf(size || 1)}. Nothing was changed`);
      }
    });
  }

  /** What is not as in the last commit, new files too. */
  async #notCommitted(): Promise<Set<string>> {
    const [{ untracked }, changed] = await Promise.all([
      this.#head(),
      this.#names(["diff", "--name-only", "--no-renames", "--ignore-submodules=all", "HEAD", "--"]),
    ]);
    return new Set([...untracked, ...changed]);
  }

  /**
   * Has Git take the files to `after`. It stops at one that it cannot write, and leaves those before it: they are taken
   * back.
   */
  async #wholly(after: string | undefined, work: () => Promise<unknown>): Promise<void> {
    const commit = await this.#lastCommit();
    if (commit === null) return void (await work());
    const mine = await this.#notCommitted();
    const how = ["diff", "--name-only", "--no-renames", commit];
    const own = after === undefined ? undefined : new Set(await this.#names([...how, after, "--"]));
    const others = async () =>
      [...(await this.#notCommitted())].filter((path) => !mine.has(path) && (own?.has(path) ?? true));
    try {
      await work();
    } catch (error) {
      if ((await this.#waits()) || (await this.#lastCommit()) !== commit || (await others()).length === 0) throw error;
      if (after !== undefined)
        await this.#withIndex(async (_, env, folder) => {
          await takeBack(this.#run, this.#top, commit, after, env, folder, mine).catch(() => undefined);
          // Git may have staged all of it already. The next commit in this folder would have that in it.
          return { unstaged: [...(own ?? [])].filter((path) => !mine.has(path)) };
        }).catch(() => undefined);
      const { length } = await others();
      const left = length > 0 ? `${filesOf(length)} could not be written back` : "Nothing was changed";
      throw new Error(`${(error as Error).message}. ${left}`);
    }
  }

  async #readRefs(): Promise<Refs> {
    const all = ["refs/heads", "refs/remotes", "refs/tags"];
    const said = await this.#lines(["for-each-ref", "--format=%(objectname) %(refname) %(symref)", ...all]);
    const refs = Bun.hash(said.join("\n")).toString(36);
    return this.#once("refs", refs, async () => {
      // What a remote calls its main branch is another name for that.
      const [commits, others] = [new Map<string, string>(), new Map<string, string>()];
      for (const line of said) {
        const [commit = "", name = "", real] = line.split(" ");
        if (/^refs\/remotes\/[^/]+\/HEAD$/.test(name)) others.set(name, real ?? "");
        else commits.set(name, commit);
      }
      const [branches = [], remoteBranches = []] = await Promise.all(
        ["refs/heads/", "refs/remotes/"].map(async (where) =>
          (
            await this.#lines([
              "for-each-ref",
              `--count=${MOST_BRANCHES + 1}`,
              "--sort=-committerdate",
              "--format=%(refname)",
              where,
            ])
          )
            .filter((name) => !others.has(name))
            .map((name) => name.slice(where.length))
            .slice(0, MOST_BRANCHES),
        ),
      );
      const count = [...commits.keys()].filter((name) => !name.startsWith("refs/tags/")).length;
      const ref = [others.get("refs/remotes/origin/HEAD") ?? "", "refs/heads/main", "refs/heads/master"].find((name) =>
        commits.has(name),
      );
      const main = ref && {
        ref,
        name: ref.replace(/^refs\/(heads|remotes\/origin)\//, ""),
        commit: commits.get(ref)!,
      };
      const otherBranches = count - branches.length - remoteBranches.length;
      return { branches, remoteBranches, otherBranches, refs, main: main || undefined };
    });
  }

  /** Git's name for a folder with nothing in it. */
  #nothing(): Promise<string> {
    return this.#line(["hash-object", "-t", "tree", "/dev/null"]);
  }

  async #head(): Promise<Head> {
    const said = await this.#git([
      "status",
      "--porcelain=v2",
      "--branch",
      "-z",
      "--untracked-files=all",
      "--no-renames",
    ]);
    const head: Head = {
      commit: null,
      branch: null,
      upstream: null,
      distance: undefined,
      untracked: [],
      changed: [],
      conflicts: new Set(),
    };
    for (const line of said.toString().split("\0")) {
      const [mark, name, ...rest] = line.split(" ");
      if (mark === "#" && name === "branch.oid" && rest[0] !== "(initial)") head.commit = rest[0] ?? null;
      if (mark === "#" && name === "branch.head" && rest[0] !== "(detached)") head.branch = rest[0] ?? null;
      if (mark === "#" && name === "branch.upstream") head.upstream = rest[0] ?? null;
      if (mark === "#" && name === "branch.ab")
        head.distance = { ahead: Math.abs(Number(rest[0])), behind: Math.abs(Number(rest[1])) };
      // Another repository inside this one ends with a slash: its files are its own.
      if (mark === "?" && !line.endsWith("/")) head.untracked.push(line.slice(2));
      if (mark === "1") head.changed.push(line.split(" ").slice(8).join(" "));
      if (mark === "u") head.conflicts.add(line.split(" ").slice(10).join(" "));
    }
    head.changed.push(...head.conflicts);
    return head;
  }

  /** A branch that follows none yet: its commits that no branch of a remote has. */
  async #unpushed({ commit, branch }: Head, hasRemote: boolean, refs: string) {
    if (!commit || !branch || !hasRemote) return { ahead: 0, behind: 0 };
    const count = () => this.#line(["rev-list", "--count", commit, "--not", "--remotes"]);
    return { ahead: Number(await this.#once("unpushed", `${commit} ${refs}`, count)), behind: 0 };
  }

  /** Whether Git would do a force push with `--force-if-includes`: it looks for the remote's commit in the branch's log. */
  async #wasHere(branch: string | null): Promise<boolean | undefined> {
    const log = ["log", "--walk-reflogs", "--format=%H", `refs/heads/${branch}`, "--"];
    const been = new Set(await this.#lines(log).catch(() => []));
    if (been.size === 0) return undefined;
    const input = ["@{upstream}", ...[...been].map((hash) => `^${hash}`)].join("\n");
    // Some of them may be gone by now.
    const never = this.#line(["rev-list", "--ignore-missing", "--max-count=1", "--stdin"], { input });
    return never.then(
      (hash) => hash === "",
      () => undefined,
    );
  }

  /** `to`: a commit, or the files as they are now. `since`: what the last commit has changed after `base`. */
  async #changes(base: string, to: { commit: string } | Head, since: string[] = []): Promise<GitChanges> {
    const { untracked, conflicts } = "untracked" in to ? to : { untracked: [], conflicts: new Set<string>() };
    const committed = "untracked" in to ? undefined : to.commit;
    // Without their names Git compares every file there is, which status has done just now.
    const named = "untracked" in to ? [...since, ...to.changed] : undefined;
    const isFew = named && named.length <= MOST_NAMED && named.join(" ").length <= LONGEST_NAMES;
    const how = [
      "diff",
      "--raw",
      "--no-abbrev",
      "--numstat",
      "-z",
      "--no-renames",
      "--no-ext-diff",
      "--no-textconv",
      base,
      ...(committed === undefined ? [] : [committed]),
      "--",
      ...(isFew ? named : []),
    ];
    const said = named?.length === 0 ? "" : await this.#git(how);
    const { files, before, after } = readDiff(said.toString());
    for (const path of conflicts) files.set(path, { lines: null, ...files.get(path), path, kind: "conflict" });
    for (const path of untracked) files.set(path, { path, kind: "new", lines: null });
    // What waits for the person is first.
    const rank = ({ kind }: Listed) => (kind === "conflict" ? 0 : 1);
    const listed = [...files.values()].sort((a, b) => rank(a) - rank(b) || (a.path < b.path ? -1 : 1));
    const fresh = new Set(untracked);
    const large = await this.#largeOf([...before.values(), ...after.values()]);
    const isLarge = ({ path }: Listed) => [before, after].some((names) => large.has(names.get(path) ?? ""));
    const shown = await Promise.all(
      listed.slice(0, MOST_FILES).map(async (file): Promise<GitFile> => {
        const path = join(this.#top, file.path);
        const at = committed === undefined ? await lstat(path).catch(() => undefined) : undefined;
        const counted = fresh.has(file.path) ? await countLines(path) : (file.lines ?? "binary");
        const lines = typeof counted === "string" ? null : counted;
        const omitted =
          typeof counted === "string"
            ? counted
            : (at?.size ?? 0) > MOST_BYTES || isLarge(file)
              ? ("large" as const)
              : undefined;
        return {
          ...file,
          lines,
          ...(omitted && { omitted }),
          version: committed ?? versionOf(base, at),
        };
      }),
    );
    const all = [...shown, ...listed.slice(MOST_FILES)];
    const sum = (side: "added" | "deleted") => all.reduce((total, { lines }) => total + (lines?.[side] ?? 0), 0);
    return { files: shown, total: listed.length, added: sum("added"), deleted: sum("deleted") };
  }

  /** Those of these files, by Git's names for them, that are too large to show. */
  async #largeOf(names: string[]): Promise<Set<string>> {
    const unknown = names.filter((name) => !this.#isLarge.has(name));
    if (unknown.length > 0) {
      const said = await this.#git(["cat-file", "--batch-check=%(objectname) %(objectsize)"], {
        input: unknown.join("\n"),
      });
      if (this.#isLarge.size > MOST_KNOWN) this.#isLarge.clear();
      // The commit of a submodule is not here, and has no size.
      for (const line of said.toString().split("\n")) {
        const [name = "", size] = line.split(" ");
        this.#isLarge.set(name, Number(size) > MOST_BYTES);
      }
    }
    return new Set(names.filter((name) => this.#isLarge.get(name)));
  }

  /** Null when there is none. */
  async #blob(name: string): Promise<Buffer | "large" | null> {
    const size = await this.#line(["cat-file", "-s", name]).catch(() => undefined);
    if (size === undefined) return null;
    if (Number(size) > MOST_BYTES) return "large";
    // Not a file, such as the commit of a submodule.
    return this.#git(["cat-file", "blob", name]).catch(() => null);
  }
}

/** The paths come on its input: there can be more than an argument list takes. */
const FROM_INPUT = ["--pathspec-from-file=-", "--pathspec-file-nul"];
/** What is another one after each stash, with either way Git keeps the names of commits. */
const STASHED_IN = ["refs/stash", "logs/refs/stash", "packed-refs", "reftable/tables.list"];

/** Git has stopped at a conflict, but remembers from another time how the person resolved it. */
const isRemembered = (error: unknown) =>
  /using previous resolution/.test(`${(error as Error).message}\n${(error as GitError).output}`);

/** `on`: the branch that the person saw, null for none. An agent may have gone to another one since. */
function refuseOther(on: string | null | undefined, branch: string | null): void {
  if (on !== undefined && on !== branch) throw new Error(OTHER_BRANCH);
}

/** These paths and the folders they are in, those furthest out first, up to so many. */
function outermost(paths: string[], most: number): Set<string> {
  const found = new Set<string>();
  for (let depth = 1, isAll = false; !isAll; depth++) {
    isAll = true;
    for (const path of paths) {
      const name = path.split("/", depth).join("/");
      found.add(name);
      if (found.size === most) return found;
      if (name !== path) isAll = false;
    }
  }
  return found;
}

const listOf = ([first, ...others]: string[]) => `${first}${others.length > 0 ? ` and ${others.length} more` : ""}`;

/** Reads `--raw -z`: `:<mode> <mode> <name> <name> A` and then a path, for each file. */
function readRaw(said: Buffer): { path: string; from: string; to: string }[] {
  const parts = said.toString().split("\0");
  return Array.from({ length: Math.floor(parts.length / 2) }, (_, i) => {
    const [mode = "", newMode = "", name = "", newName = ""] = parts[2 * i]!.slice(1).split(" ");
    return { path: parts[2 * i + 1]!, from: `${mode} ${name}`, to: `${newMode} ${newName}` };
  });
}

/** Names a file as it is now, compared with this commit. */
const versionOf = (base: string, at: Stats | undefined) =>
  `${base.slice(0, 12)}-${at ? `${at.mtimeMs}-${at.size}` : "gone"}`;

type Listed = Omit<GitFile, "version" | "omitted">;

/**
 * Reads `git diff --raw --numstat -z`: first `:… A` and a path for each file, then `1\t2\tpath`. `before` and `after`:
 * Git's names for the files, by path, where there was one, and one is known.
 */
function readDiff(said: string) {
  const files = new Map<string, Listed>();
  const before = new Map<string, string>();
  const after = new Map<string, string>();
  const parts = said.split("\0");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    if (part.startsWith(":")) {
      const path = parts[++i] ?? "";
      const letter = part.at(-1);
      const [, , was = "", is = ""] = part.split(" ");
      if (/[^0]/.test(was)) before.set(path, was);
      if (/[^0]/.test(is)) after.set(path, is);
      const kind = letter === "A" ? "new" : letter === "D" ? "deleted" : letter === "U" ? "conflict" : "changed";
      // A file in conflict comes twice.
      if (files.get(path)?.kind !== "conflict") files.set(path, { path, kind, lines: null });
      continue;
    }
    const [added, deleted, ...rest] = part.split("\t");
    const file = files.get(rest.join("\t"));
    if (file && added !== "-") file.lines = { added: Number(added), deleted: Number(deleted) };
  }
  return { files, before, after };
}

/** The file as it is now, a link as where it leads. Null when there is none. */
async function readWorking(path: string): Promise<Buffer | "large" | null> {
  const at = await lstat(path).catch(() => undefined);
  if (at?.isSymbolicLink()) return Buffer.from(await readlink(path));
  if (!at?.isFile()) return null;
  return at.size > MOST_BYTES ? "large" : readFile(path);
}

const isBinary = (bytes: Buffer) => bytes.subarray(0, BINARY_BYTES).includes(0);

async function countLines(path: string): Promise<NonNullable<GitFile["lines"]> | GitOmitted> {
  const bytes = await readWorking(path).catch(() => null);
  if (bytes === "large") return "large";
  if (!bytes || isBinary(bytes)) return "binary";
  let added = bytes.length > 0 && bytes.at(-1) !== 10 ? 1 : 0;
  for (const byte of bytes) if (byte === 10) added++;
  return { added, deleted: 0 };
}
