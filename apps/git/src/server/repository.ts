import type { GitChanges, GitFile, GitOmitted, GitScope, GitStatus, GitText } from "../git";
import { existsSync } from "node:fs";
import { lstat, readFile, readlink, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import { git, GitError } from "./command";

/** A list longer than this is cut: nobody reads it, and it is sent with every change. */
const MOST_FILES = 300;
const MOST_BRANCHES = 100;
/** A text larger than this is not shown, and its lines are not counted. */
const MOST_BYTES = 1024 * 1024;
/** Where Git looks for a zero byte, too. */
const BINARY_BYTES = 8000;
/** For what a hook or the network has a part in. */
const LONG_MS = 5 * 60_000;

type Head = {
  /** Null before the first commit. */
  commit: string | null;
  branch: string | null;
  /** Against the branch it follows. Undefined when it follows none that is there. */
  distance: { ahead: number; behind: number } | undefined;
  untracked: string[];
  conflicts: Set<string>;
};

/** One repository on this computer. */
export class Repository {
  readonly #top: string;
  /** Its own folder in `.git`; a second worktree shares the rest of that with the first. */
  readonly #folder: string;
  readonly #common: string;
  /** What the files were last compared with. */
  #bases: Partial<Record<GitScope, string>> = {};
  /** The last thing that changes something: two at once would fail at Git's lock. */
  #last: Promise<unknown> = Promise.resolve();

  private constructor(top: string, folder: string, common: string) {
    this.#top = top;
    this.#folder = folder;
    this.#common = common;
  }

  /** The one that `cwd` is in. `own`: only if it starts there, not further up. */
  static async of(cwd: string, own = false): Promise<Repository | null> {
    if (!existsSync(cwd)) throw new Error(`${cwd} is not there any more`);
    if (!Bun.which("git")) return null;
    try {
      const said = await git(cwd, ["rev-parse", "--show-toplevel", "--absolute-git-dir", "--git-common-dir"], {
        env: { LC_ALL: "C", ...(own && { GIT_CEILING_DIRECTORIES: dirname(cwd) }) },
      });
      const [top = cwd, folder = "", common = ""] = said.toString().split("\n");
      return new Repository(top, folder, resolve(cwd, common));
    } catch (error) {
      // In `.git` itself, or in a repository without files, there is nothing to show either.
      if (error instanceof GitError && /not a git repository|must be run in a work tree/.test(error.message))
        return null;
      throw error;
    }
  }

  /** What to watch to know of every change. */
  get folders(): string[] {
    return [this.#top, ...[this.#folder, this.#common].filter((folder) => !folder.startsWith(`${this.#top}/`))];
  }

  async status(): Promise<GitStatus> {
    const [head, branches, remotes, main] = await Promise.all([
      this.#head(),
      this.#lines([
        "for-each-ref",
        `--count=${MOST_BRANCHES}`,
        "--sort=-committerdate",
        "--format=%(refname:lstrip=2)",
        "refs/heads",
      ]),
      this.#lines(["remote"]),
      this.#main(),
    ]);
    const { commit, branch } = head;
    const base = commit ?? (await this.#line(["hash-object", "-t", "tree", "/dev/null"]));
    const left =
      commit && main && branch !== main.name
        ? await this.#line(["merge-base", commit, main.ref]).catch(() => null)
        : null;
    this.#bases = { uncommitted: base, ...(left && { wholeBranch: left }) };
    const [uncommitted, wholeBranch, distance] = await Promise.all([
      this.#changes(base, head),
      left ? this.#changes(left, head) : null,
      head.distance ?? this.#unpushed(head, remotes.length > 0),
    ]);
    const now = { commit, branch, branches, hasRemote: remotes.length > 0, ...distance, uncommitted, wholeBranch };
    return { top: this.#top, ...now };
  }

  async text(scope: GitScope, path: string): Promise<GitText> {
    if (!this.#bases[scope]) await this.status();
    const base = this.#bases[scope];
    if (!base) throw new Error("There is nothing to compare this branch with");
    const [before, after] = await Promise.all([this.#blob(`${base}:${path}`), readWorking(join(this.#top, path))]);
    if (before === "large" || after === "large") return { omitted: "large" };
    if ([before, after].some((bytes) => bytes && isBinary(bytes))) return { omitted: "binary" };
    const text = { oldText: before?.toString() ?? null, newText: after?.toString() ?? null };
    // As JSON a control character takes six bytes, and an answer over 10 MB ends the connection.
    return Buffer.byteLength(JSON.stringify(text)) > 8 * MOST_BYTES ? { omitted: "large" } : text;
  }

  /** Commits these files as they are now, whatever else is staged. Null: everything. */
  commit(message: string, paths: string[] | null): Promise<void> {
    return this.#change(async () => {
      const { untracked, conflicts } = await this.#head();
      if (conflicts.size > 0) throw new Error("There are conflicts to resolve first");
      const said = `--message=${message}`;
      if (paths === null) {
        await this.#git(["add", "--all"]);
        await this.#git(["commit", said], { timeout: LONG_MS });
        return;
      }
      const known = new Set(untracked);
      const fresh = paths.filter((path) => known.has(path));
      if (fresh.length > 0) await this.#git(["add", ...FROM_INPUT], { input: fresh.join("\0") });
      await this.#git(["commit", said, "--only", ...FROM_INPUT], { input: paths.join("\0"), timeout: LONG_MS });
    });
  }

  push(): Promise<void> {
    return this.#change(async () => {
      const [{ branch, distance }, remotes] = await Promise.all([this.#head(), this.#lines(["remote"])]);
      const remote = remotes.includes("origin") ? "origin" : remotes[0];
      if (!branch || !remote) throw new Error("There is nowhere to push this to");
      // In full: a name that starts with a plus would be an order to overwrite. `simple`: never to a branch of another name, whatever the person's settings say.
      const where = distance ? [] : ["--set-upstream", remote, `refs/heads/${branch}:refs/heads/${branch}`];
      await this.#git(["-c", "push.default=simple", "push", ...where], { timeout: LONG_MS });
    });
  }

  pull(): Promise<void> {
    return this.#change(() => this.#git(["pull", "--ff-only"], { timeout: LONG_MS }));
  }

  switchTo(branch: string, create: boolean): Promise<void> {
    return this.#change(() => this.#git(["switch", create ? "--create" : "--no-guess", branch], { timeout: LONG_MS }));
  }

  discard(path: string): Promise<void> {
    return this.#change(async () => {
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

  async #line(args: string[]): Promise<string> {
    return (await this.#git(args)).toString().trim();
  }

  async #lines(args: string[]): Promise<string[]> {
    return (await this.#line(args)).split("\n").filter(Boolean);
  }

  #change(work: () => Promise<unknown>): Promise<void> {
    const done = this.#last.then(work).then(() => undefined);
    this.#last = done.catch(() => undefined);
    return done;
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
    const head: Head = { commit: null, branch: null, distance: undefined, untracked: [], conflicts: new Set() };
    for (const line of said.toString().split("\0")) {
      const [mark, name, ...rest] = line.split(" ");
      if (mark === "#" && name === "branch.oid" && rest[0] !== "(initial)") head.commit = rest[0] ?? null;
      if (mark === "#" && name === "branch.head" && rest[0] !== "(detached)") head.branch = rest[0] ?? null;
      if (mark === "#" && name === "branch.ab")
        head.distance = { ahead: Math.abs(Number(rest[0])), behind: Math.abs(Number(rest[1])) };
      // Another repository inside this one ends with a slash: its files are its own.
      if (mark === "?" && !line.endsWith("/")) head.untracked.push(line.slice(2));
      if (mark === "u") head.conflicts.add(line.split(" ").slice(10).join(" "));
    }
    return head;
  }

  /** The branch others start from: the remote's, or one with a usual name. */
  async #main(): Promise<{ ref: string; name: string } | undefined> {
    const remote = await this.#line(["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"]).catch(() => "");
    for (const ref of [remote, "refs/heads/main", "refs/heads/master"].filter(Boolean)) {
      const there = await this.#git(["rev-parse", "--verify", "--quiet", ref]).catch(() => undefined);
      if (there) return { ref, name: ref.replace(/^refs\/(heads|remotes\/origin)\//, "") };
    }
    return undefined;
  }

  /** A branch that follows none yet: its commits that no branch of a remote has. */
  async #unpushed({ commit, branch }: Head, hasRemote: boolean): Promise<{ ahead: number; behind: number }> {
    if (!commit || !branch || !hasRemote) return { ahead: 0, behind: 0 };
    return { ahead: Number(await this.#line(["rev-list", "--count", commit, "--not", "--remotes"])), behind: 0 };
  }

  async #changes(base: string, { untracked, conflicts }: Head): Promise<GitChanges> {
    const said = await this.#git([
      "diff",
      "--raw",
      "--no-abbrev",
      "--numstat",
      "-z",
      "--no-renames",
      "--no-ext-diff",
      "--no-textconv",
      base,
      "--",
    ]);
    const { files, before } = readDiff(said.toString());
    for (const [path, file] of files) if (conflicts.has(path)) file.kind = "conflict";
    for (const path of untracked) files.set(path, { path, kind: "new", lines: null });
    const listed = [...files.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
    const fresh = new Set(untracked);
    const large = await this.#largeOf(before);
    const shown = await Promise.all(
      listed.slice(0, MOST_FILES).map(async (file): Promise<GitFile> => {
        const path = join(this.#top, file.path);
        const at = await lstat(path).catch(() => undefined);
        const counted = fresh.has(file.path) ? await countLines(path) : (file.lines ?? "binary");
        const lines = typeof counted === "string" ? null : counted;
        const omitted =
          typeof counted === "string"
            ? counted
            : (at?.size ?? 0) > MOST_BYTES || large.has(before.get(file.path) ?? "")
              ? ("large" as const)
              : undefined;
        return {
          ...file,
          lines,
          ...(omitted && { omitted }),
          version: `${base.slice(0, 12)}-${at ? `${at.mtimeMs}-${at.size}` : "gone"}`,
        };
      }),
    );
    const all = [...shown, ...listed.slice(MOST_FILES)];
    const sum = (side: "added" | "deleted") => all.reduce((total, { lines }) => total + (lines?.[side] ?? 0), 0);
    return { files: shown, total: listed.length, added: sum("added"), deleted: sum("deleted") };
  }

  /** Those of these files, as they were before, that are too large to show. */
  async #largeOf(before: Map<string, string>): Promise<Set<string>> {
    if (before.size === 0) return new Set();
    const said = await this.#git(["cat-file", "--batch-check=%(objectname) %(objectsize)"], {
      input: [...before.values()].join("\n"),
    });
    const sizes = said
      .toString()
      .split("\n")
      .map((line) => line.split(" "));
    // The commit of a submodule is not here, and has no size.
    return new Set(sizes.flatMap(([name = "", size]) => (Number(size) > MOST_BYTES ? [name] : [])));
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

type Listed = Omit<GitFile, "version" | "omitted">;

/**
 * Reads `git diff --raw --numstat -z`: first `:… A` and a path for each file, then `1\t2\tpath`. `before`: Git's
 * names for the files that were there, by path.
 */
function readDiff(said: string): { files: Map<string, Listed>; before: Map<string, string> } {
  const files = new Map<string, Listed>();
  const before = new Map<string, string>();
  const parts = said.split("\0");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    if (part.startsWith(":")) {
      const path = parts[++i] ?? "";
      const letter = part.at(-1);
      const name = part.split(" ")[2] ?? "";
      if (/[^0]/.test(name)) before.set(path, name);
      const kind = letter === "A" ? "new" : letter === "D" ? "deleted" : letter === "U" ? "conflict" : "changed";
      // A file in conflict comes twice.
      if (files.get(path)?.kind !== "conflict") files.set(path, { path, kind, lines: null });
      continue;
    }
    const [added, deleted, ...rest] = part.split("\t");
    const file = files.get(rest.join("\t"));
    if (file && added !== "-") file.lines = { added: Number(added), deleted: Number(deleted) };
  }
  return { files, before };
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
