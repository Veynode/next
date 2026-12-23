import { afterEach, beforeEach, expect, test } from "bun:test";
import type { GitChanges, GitPart, GitStatus } from "../git";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { explain, git } from "./command";
import { Repository } from "./repository";
import { RepositoryWatch } from "./watch";

let home: string;
let top: string;
const settings = process.env.GIT_CONFIG_GLOBAL;

const run = async (...args: string[]) => (await git(top, args)).toString().trim();
const put = (path: string, text: string | Buffer) => writeFileSync(join(top, path), text);
const read = (path: string) => readFileSync(join(top, path), "utf8");
const open = async () => (await Repository.of(top))!;
const brief = ({ files }: GitChanges) =>
  files.map(({ path, kind, lines }) => `${kind} ${path} ${lines ? `+${lines.added} -${lines.deleted}` : "?"}`);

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

async function firstCommit() {
  put("a.txt", "one\ntwo\n");
  put("src/b.txt", "b\n");
  put("gone.txt", "x\n");
  await run("add", "--all");
  await run("commit", "--quiet", "--message=first");
}

async function withRemote() {
  await git(home, ["init", "--quiet", "--bare", "remote.git"]);
  await run("remote", "add", "origin", join(home, "remote.git"));
}

test("a folder outside a repository has none, and one of Veynode's own does not take the one around it", async () => {
  expect(await Repository.of(home)).toBeNull();
  expect(await (await Repository.of(join(top, "src")))?.status()).toMatchObject({ top });
  expect(await Repository.of(join(top, "src"), true)).toBeNull();
  await expect(Repository.of(join(top, "nowhere"))).rejects.toThrow("not there any more");
});

test("what is not committed is listed with its lines, staged or not", async () => {
  await firstCommit();
  put("a.txt", "one\n2\nthree\n");
  await run("add", "a.txt");
  put("src/new file.txt", "1\n2");
  put("ünï.bin", Buffer.from([1, 0, 2]));
  rmSync(join(top, "gone.txt"));
  const status = await (await open()).status();
  expect(status).toMatchObject({ branch: "main", branches: ["main"], hasRemote: false, ahead: 0, wholeBranch: null });
  expect(brief(status.uncommitted)).toEqual([
    "changed a.txt +2 -1",
    "deleted gone.txt +0 -1",
    "new src/new file.txt +2 -0",
    "new ünï.bin ?",
  ]);
  expect(status.uncommitted).toMatchObject({ total: 4, added: 4, deleted: 2 });
});

test("before the first commit everything is new, and can be committed", async () => {
  put("a.txt", "one\n");
  put("b.txt", "two\n");
  const repository = await open();
  expect(brief((await repository.status()).uncommitted)).toEqual(["new a.txt +1 -0", "new b.txt +1 -0"]);
  await repository.commit({ message: "First", paths: ["a.txt"] });
  expect(await run("log", "--format=%s")).toBe("First");
  expect(brief((await repository.status()).uncommitted)).toEqual(["new b.txt +1 -0"]);
});

test("a commit has the chosen files as they are now, and leaves what else is staged", async () => {
  await firstCommit();
  put("a.txt", "one\n");
  put("src/b.txt", "staged\n");
  await run("add", "src/b.txt");
  put("*.txt", "a name that is also a pattern\n");
  rmSync(join(top, "gone.txt"));
  const repository = await open();
  await repository.commit({
    message: "-m is no option\n\n# nor is this a comment",
    paths: ["a.txt", "*.txt", "gone.txt"],
  });
  expect((await run("show", "--no-renames", "--name-status", "--format=")).split("\n")).toEqual([
    "A\t*.txt",
    "M\ta.txt",
    "D\tgone.txt",
  ]);
  expect(await run("log", "-1", "--format=%s")).toBe("-m is no option");
  expect(await run("diff", "--cached", "--name-only")).toBe("src/b.txt");
  await repository.commit({ message: "The rest", paths: null });
  expect((await repository.status()).uncommitted.total).toBe(0);
  await expect(repository.commit({ message: "Nothing", paths: null })).rejects.toThrow("nothing to commit");
});

/** `a.txt` with a change at its start and one at its end, and what else a commit can meet. */
async function twoChanges() {
  put("a.txt", "1\n2\n3\n4\n5\n");
  put("src/b.txt", "b\n");
  put("gone.txt", "x\n");
  chmodSync(join(top, "a.txt"), 0o755);
  await run("add", "--all");
  await run("commit", "--quiet", "--message=first");
  put("a.txt", "one\n2\n3\n4\nfive\n");
  put("src/b.txt", "staged\n");
  await run("add", "src/b.txt");
  put("new.txt", "n\n");
  rmSync(join(top, "gone.txt"));
  const repository = await open();
  const { files } = (await repository.status()).uncommitted;
  const { version } = files.find(({ path }) => path === "a.txt")!;
  const first: GitPart = { path: "a.txt", version, blocks: [{ old: [0, 1], new: [0, 1] }] };
  return { repository, first };
}

test("a commit can have some of the changes in a file, and leaves the others", async () => {
  const { repository, first } = await twoChanges();
  await repository.commit({ message: "Some", paths: ["new.txt", "gone.txt"], parts: [first] });
  expect((await run("show", "--no-renames", "--name-status", "--format=")).split("\n")).toEqual([
    "M\ta.txt",
    "D\tgone.txt",
    "A\tnew.txt",
  ]);
  expect(await run("show", "HEAD:a.txt")).toBe("one\n2\n3\n4\n5");
  expect(await run("ls-tree", "--format=%(objectmode)", "HEAD", "a.txt")).toBe("100755");
  expect(read("a.txt")).toBe("one\n2\n3\n4\nfive\n");
  // Not trimmed: the first column says what is staged.
  expect((await git(top, ["status", "--porcelain"])).toString()).toBe(" M a.txt\nM  src/b.txt\n");
  expect(await run("show", ":src/b.txt")).toBe("staged");
});

test("changes of a file that is another one by now are not committed, nor what a hook refuses", async () => {
  const { repository, first } = await twoChanges();
  const before = await run("status", "--porcelain");
  put(".git/hooks/pre-commit", "#!/bin/sh\ngit show :a.txt >seen\nexit 1\n");
  chmodSync(join(top, ".git/hooks/pre-commit"), 0o755);
  await expect(repository.commit({ message: "Some", paths: [], parts: [first] })).rejects.toThrow();
  // It is asked about what would be committed.
  expect(read("seen")).toBe("one\n2\n3\n4\n5\n");
  rmSync(join(top, "seen"));
  expect(await run("status", "--porcelain")).toBe(before);
  rmSync(join(top, ".git/hooks/pre-commit"));
  put("a.txt", "zero\none\n2\n3\n4\nfive\n");
  await expect(repository.commit({ message: "Some", paths: [], parts: [first] })).rejects.toThrow("changed meanwhile");
  expect(await run("log", "--format=%s")).toBe("first");
});

test("the last commit gets another message, or more in it, unless there is a newer one", async () => {
  const { repository, first } = await twoChanges();
  const head = () => run("rev-parse", "HEAD");
  const amend = await head();
  await repository.commit({ message: "Better\n\nWith a reason", paths: [], amend });
  expect(await repository.status()).toMatchObject({ message: "Better\n\nWith a reason", uncommitted: { total: 4 } });
  expect(await run("diff", "--cached", "--name-only")).toBe("src/b.txt");
  expect(await run("show", "HEAD:a.txt")).toBe("1\n2\n3\n4\n5");
  await expect(repository.commit({ message: "Old", paths: [], amend })).rejects.toThrow("newer commit");
  await repository.commit({ message: "More", paths: ["new.txt"], amend: await head() });
  const { version } = (await repository.status()).uncommitted.files.find(({ path }) => path === "a.txt")!;
  await repository.commit({ message: "Most", paths: [], parts: [{ ...first, version }], amend: await head() });
  expect(await run("log", "--format=%s")).toBe("Most");
  expect(await run("show", "HEAD:a.txt")).toBe("one\n2\n3\n4\n5");
  expect(brief((await repository.status()).uncommitted)).toEqual([
    "changed a.txt +1 -1",
    "deleted gone.txt +0 -1",
    "changed src/b.txt +1 -1",
  ]);
});

test("chosen files are put aside without what else is staged, and come back", async () => {
  const { repository } = await twoChanges();
  const before = brief((await repository.status()).uncommitted);
  await repository.stash("For later", ["a.txt", "new.txt", "gone.txt"]);
  const after = await repository.status();
  expect(brief(after.uncommitted)).toEqual(["changed src/b.txt +1 -1"]);
  expect(await run("diff", "--cached", "--name-only")).toBe("src/b.txt");
  expect(after.stashes).toMatchObject([{ message: "For later", branch: "main" }]);
  const { hash } = after.stashes[0]!;
  expect(brief((await repository.stashDetail(hash)).changes)).toEqual([
    "changed a.txt +2 -2",
    "deleted gone.txt +0 -1",
    "new new.txt +1 -0",
  ]);
  expect(await repository.text(`stash:${hash}`, "new.txt")).toEqual({ oldText: null, newText: "n\n" });
  expect(await repository.text(`stash:${hash}`, "gone.txt")).toEqual({ oldText: "x\n", newText: null });
  await repository.unstash(hash, false);
  const back = await repository.status();
  expect(brief(back.uncommitted)).toEqual(before);
  expect(back.stashes).toHaveLength(1);
  await repository.stash("", null);
  const { uncommitted, stashes } = await repository.status();
  expect(uncommitted.total).toBe(0);
  expect(stashes.map(({ message }) => message)).toEqual([null, "For later"]);
  await repository.dropStash(hash);
  await repository.unstash(stashes[0]!.hash, true);
  expect(await repository.status()).toMatchObject({ stashes: [], uncommitted: { total: 4 } });
  await expect(repository.unstash(hash, true)).rejects.toThrow("gone");
});

test("a stash that does not fit changes nothing, and is kept", async () => {
  const { repository } = await twoChanges();
  await repository.stash("", null);
  const { hash } = (await repository.status()).stashes[0]!;
  const refused = async (why: string) => {
    const before = await run("status", "--porcelain");
    await expect(repository.unstash(hash, true)).rejects.toThrow(why);
    expect(await run("status", "--porcelain")).toBe(before);
    expect((await repository.status()).stashes).toHaveLength(1);
  };
  put("a.txt", "mine\n");
  await refused("1 file changed here too");
  await run("restore", "a.txt");
  // Git would bring the others back, and then say that this one is there.
  put("new.txt", "mine\n");
  await refused("1 file changed here too");
  rmSync(join(top, "new.txt"));
  put("a.txt", "eins\n2\n3\n4\n5\n");
  await repository.commit({ message: "Another start", paths: ["a.txt"] });
  await refused("Conflicts in 1 file. Nothing was changed");
  // On another branch, which has not what it was made on.
  await run("switch", "--quiet", "--orphan", "other");
  mkdirSync(join(top, "src"), { recursive: true });
  put("a.txt", "1\n2\n3\n4\n5\n");
  put("src/b.txt", "b\n");
  put("gone.txt", "x\n");
  await repository.commit({ message: "Elsewhere", paths: null });
  await repository.unstash(hash, true);
  expect(read("a.txt")).toBe("one\n2\n3\n4\nfive\n");
});

test("the text of a file, before and after", async () => {
  await firstCommit();
  put("a.txt", "one\n");
  put("new.txt", "n\n");
  put("data.bin", Buffer.from([1, 0, 2]));
  put("large.txt", "x".repeat(2 * 1024 * 1024));
  rmSync(join(top, "gone.txt"));
  const repository = await open();
  const text = (path: string) => repository.text("uncommitted", path);
  expect(await text("a.txt")).toEqual({ oldText: "one\ntwo\n", newText: "one\n" });
  expect(await text("new.txt")).toEqual({ oldText: null, newText: "n\n" });
  expect(await text("gone.txt")).toEqual({ oldText: "x\n", newText: null });
  expect(await text("data.bin")).toEqual({ omitted: "binary" });
  expect(await text("large.txt")).toEqual({ omitted: "large" });
  await expect(repository.text("wholeBranch", "a.txt")).rejects.toThrow("nothing to compare");
});

test("a file whose text is not shown is listed with why", async () => {
  await firstCommit();
  const large = "x\n".repeat(1024 * 1024);
  put("was-large.txt", large);
  put("was.bin", Buffer.from([1, 0, 2]));
  await run("add", "--all");
  await run("commit", "--quiet", "--message=second");
  rmSync(join(top, "was-large.txt"));
  rmSync(join(top, "was.bin"));
  put("a.txt", large);
  put("new-large.txt", large);
  put("new.bin", Buffer.from([1, 0, 2]));
  put("new.txt", "n\n");
  const { files } = (await (await open()).status()).uncommitted;
  expect(Object.fromEntries(files.map(({ path, omitted }) => [path, omitted]))).toEqual({
    "a.txt": "large",
    "new-large.txt": "large",
    "new.bin": "binary",
    "new.txt": undefined,
    "was-large.txt": "large",
    "was.bin": "binary",
  });
});

test("a branch is compared with where it left the main one", async () => {
  await firstCommit();
  const repository = await open();
  await repository.switchTo("feature", true);
  put("a.txt", "one\ntwo\nthree\n");
  await repository.commit({ message: "Three", paths: ["a.txt"] });
  await run("switch", "--quiet", "main");
  put("later.txt", "on main\n");
  await repository.commit({ message: "Later", paths: null });
  await repository.switchTo("feature", false);
  put("open.txt", "not committed\n");
  const status = await repository.status();
  expect(status.branch).toBe("feature");
  expect(status.branches.toSorted()).toEqual(["feature", "main"]);
  expect(brief(status.wholeBranch!)).toEqual(["changed a.txt +1 -0", "new open.txt +1 -0"]);
  expect(brief(status.uncommitted)).toEqual(["new open.txt +1 -0"]);
  expect(await repository.text("wholeBranch", "a.txt")).toMatchObject({ oldText: "one\ntwo\n" });
  await expect(repository.switchTo("nowhere", false)).rejects.toThrow("nowhere");
});

test("discarding takes a file back to the last commit, and deletes one that is not in it", async () => {
  await firstCommit();
  const repository = await open();
  put("a.txt", "changed\n");
  await run("add", "a.txt");
  put("a.txt", "changed again\n");
  put("staged.txt", "s\n");
  await run("add", "staged.txt");
  put("loose.txt", "l\n");
  put("src/b.txt", "kept\n");
  rmSync(join(top, "gone.txt"));
  for (const path of ["a.txt", "staged.txt", "loose.txt", "gone.txt"]) await repository.discard(path);
  expect([read("a.txt"), read("gone.txt")]).toEqual(["one\ntwo\n", "x\n"]);
  expect([existsSync(join(top, "staged.txt")), existsSync(join(top, "loose.txt"))]).toEqual([false, false]);
  expect(brief((await repository.status()).uncommitted)).toEqual(["changed src/b.txt +1 -1"]);
});

test("a new branch is pushed to one of its name, and a pull brings what others pushed", async () => {
  await firstCommit();
  await withRemote();
  const repository = await open();
  expect(await repository.status()).toMatchObject({ hasRemote: true, ahead: 1, behind: 0 });
  await repository.push();
  expect(await repository.status()).toMatchObject({ ahead: 0, behind: 0 });
  await git(home, ["clone", "--quiet", "remote.git", "other"]);
  const other = (await Repository.of(join(home, "other")))!;
  writeFileSync(join(home, "other", "theirs.txt"), "t\n");
  await other.commit({ message: "Theirs", paths: null });
  await other.push();
  put("mine.txt", "m\n");
  await repository.commit({ message: "Mine", paths: null });
  expect(await repository.status()).toMatchObject({ ahead: 1 });
  await expect(repository.push()).rejects.toThrow("rejected");
  await expect(repository.pull()).rejects.toThrow();
  await run("reset", "--quiet", "--hard", "HEAD~1");
  await repository.pull();
  expect(read("theirs.txt")).toBe("t\n");
});

test("a commit that is pushed can be replaced there too, but not one that was never here", async () => {
  await firstCommit();
  await withRemote();
  const repository = await open();
  await repository.push();
  await git(home, ["clone", "--quiet", "remote.git", "other"]);
  const amend = async (message: string) =>
    repository.commit({ message, paths: [], amend: await run("rev-parse", "HEAD") });
  const there = () => git(home, ["--git-dir=remote.git", "log", "--format=%s", "main"]).then(String);
  await amend("Better");
  const status = await repository.status();
  expect(status).toMatchObject({ upstream: "origin/main", ahead: 1, behind: 1 });
  const replaced = await repository.log({ ref: "refs/remotes/origin/main", without: "HEAD" }, 0, 5);
  expect(replaced.commits.map(({ subject }) => subject)).toEqual(["first"]);
  await expect(repository.push()).rejects.toThrow("rejected");
  await repository.forcePush();
  expect(await there()).toBe("Better\n");
  expect(await repository.status()).toMatchObject({ ahead: 0, behind: 0 });

  const other = (await Repository.of(join(home, "other")))!;
  await git(join(home, "other"), ["fetch", "--quiet"]);
  await git(join(home, "other"), ["reset", "--quiet", "--hard", "origin/main"]);
  writeFileSync(join(home, "other", "theirs.txt"), "t\n");
  await other.commit({ message: "Theirs", paths: null });
  await other.push();
  await amend("Best");
  await expect(repository.forcePush()).rejects.toThrow("never here. Nothing was pushed");
  // Also when the last fetch has brought them.
  await repository.fetch();
  await expect(repository.forcePush()).rejects.toThrow("never here. Nothing was pushed");
  expect(await there()).toBe("Theirs\nBetter\n");
});

test("a branch that follows one of another name is not pushed to that", async () => {
  await firstCommit();
  await withRemote();
  const repository = await open();
  await repository.push();
  await run("switch", "--quiet", "--create", "feature", "--track", "origin/main");
  put("a.txt", "f\n");
  await repository.commit({ message: "Feature", paths: null });
  await expect(repository.push()).rejects.toThrow("upstream branch");
  await expect(repository.forcePush()).rejects.toThrow("none of its name");
  expect(await run("rev-parse", "origin/main")).toBe(await run("rev-parse", "main"));
});

test("a branch whose name starts with a plus does not overwrite the one without it", async () => {
  await firstCommit();
  await withRemote();
  const repository = await open();
  await repository.push();
  const theirs = await run("rev-parse", "main");
  put("a.txt", "other\n");
  await run("commit", "--quiet", "--all", "--amend", "--message=Other");
  await repository.switchTo("+main", true);
  await repository.push();
  expect(await run("rev-parse", "origin/main")).toBe(theirs);
  expect(await run("rev-parse", "origin/+main")).toBe(await run("rev-parse", "HEAD"));
});

test("files in conflict are marked, and are not committed by accident", async () => {
  await firstCommit();
  const repository = await open();
  await repository.switchTo("theirs", true);
  put("a.txt", "theirs\n");
  await repository.commit({ message: "Theirs", paths: null });
  await repository.switchTo("main", false);
  put("a.txt", "ours\n");
  await repository.commit({ message: "Ours", paths: null });
  await run("merge", "theirs").catch(() => {});
  expect((await repository.status()).uncommitted.files).toMatchObject([{ path: "a.txt", kind: "conflict" }]);
  await expect(repository.commit({ message: "Merge", paths: null })).rejects.toThrow("conflicts");
});

/** `main` and `side`, which both changed a.txt since the first commit; `side` has c.txt besides, in a commit before. */
async function twoSides() {
  await firstCommit();
  const repository = await open();
  await repository.switchTo("side", true);
  put("c.txt", "c\n");
  await repository.commit({ message: "Add c", paths: null });
  put("a.txt", "side\n");
  await repository.commit({ message: "Side", paths: null });
  await repository.switchTo("main", false);
  put("a.txt", "main\n");
  await repository.commit({ message: "Main", paths: null });
  return repository;
}

test("a history has the commits of a branch or of all, some at a time", async () => {
  const repository = await twoSides();
  await run("tag", "v1", "side~1");
  const log = async (ref: string | null, skip = 0, most = 10) => {
    const { commits, more } = await repository.log({ ref }, skip, most);
    return { said: commits.map(({ subject }) => subject), more };
  };
  expect(await log("HEAD")).toEqual({ said: ["Main", "first"], more: false });
  expect(await log("refs/heads/side", 0, 2)).toEqual({ said: ["Side", "Add c"], more: true });
  expect(await log("refs/heads/side", 2, 2)).toEqual({ said: ["first"], more: false });
  expect((await log(null)).said.toSorted()).toEqual(["Add c", "Main", "Side", "first"]);
  expect(await log("refs/heads/gone")).toEqual({ said: [], more: false });
  const { commits } = await repository.log({ ref: "refs/heads/side" }, 0, 10);
  expect(commits.map(({ refs }) => refs)).toEqual([["refs/heads/side"], ["refs/tags/v1"], []]);
  expect(commits[0]!.parents).toEqual([commits[1]!.hash]);
  expect(commits[0]).toMatchObject({ author: "Veynode", hash: await run("rev-parse", "side") });
});

test("a commit comes before its parent, also when both were made in the same second", async () => {
  await firstCommit();
  const at = { env: { GIT_COMMITTER_DATE: "2026-01-02T03:04:05Z" } };
  for (const name of ["a", "b", "c"]) {
    await git(top, ["commit", "--quiet", "--allow-empty", `--message=${name}`], at);
    await run("branch", name);
  }
  const { commits } = await (await open()).log({ ref: null }, 0, 10);
  expect(commits.map(({ subject }) => subject)).toEqual(["c", "b", "a", "first"]);
});

test("a repository without a commit has an empty history", async () => {
  const repository = await open();
  expect(await repository.log({ ref: "HEAD" }, 0, 10)).toEqual({ commits: [], more: false });
  expect(await repository.log({ ref: null }, 0, 10)).toEqual({ commits: [], more: false });
});

test("a commit is found by its message, its author or its name, and a file's by all names it had", async () => {
  await firstCommit();
  await run("mv", "a.txt", "moved.txt");
  await run("commit", "--quiet", "--message=Move (it)", "--author=Ada <ada@example.com>");
  put("src/b.txt", "2\n");
  await run("commit", "--quiet", "--all", "--message=Second\n\nabout ada");
  const repository = await open();
  const found = async (of: { query?: string; path?: string }, skip = 0, most = 10) =>
    (await repository.log({ ref: "HEAD", ...of }, skip, most)).commits.map(({ subject }) => subject);
  expect(await found({ query: "move (IT" })).toEqual(["Move (it)"]);
  expect((await found({ query: "ADA" })).toSorted()).toEqual(["Move (it)", "Second"]);
  expect([...(await found({ query: "ada" }, 0, 1)), ...(await found({ query: "ada" }, 1, 1))].toSorted()).toEqual([
    "Move (it)",
    "Second",
  ]);
  expect(await found({ query: (await run("rev-parse", "HEAD~1")).slice(0, 8) })).toEqual(["Move (it)"]);
  expect(await found({ path: "moved.txt" })).toEqual(["Move (it)", "first"]);
});

test("a commit is shown with what it changed, the first one and a merge too", async () => {
  await firstCommit();
  const first = await run("rev-parse", "HEAD");
  put("a.txt", "one\n");
  put("data.bin", Buffer.from([1, 0, 2]));
  put("large.txt", "x\n".repeat(1024 * 1024));
  await run("add", "--all");
  await run("commit", "--quiet", "--message=Second\n\nWhy it is.\n\n- so");
  const second = await run("rev-parse", "HEAD");
  // What is in the folder now is not asked.
  put("a.txt", "now\n");
  const repository = await open();
  const detail = await repository.commitDetail(second);
  expect(detail).toMatchObject({ subject: "Second", body: "Why it is.\n\n- so", email: "veynode@example.com" });
  expect(detail.changes.files.map(({ path, kind, omitted }) => [path, kind, omitted])).toEqual([
    ["a.txt", "changed", undefined],
    ["data.bin", "new", "binary"],
    ["large.txt", "new", "large"],
  ]);
  expect(await repository.text(`commit:${second}`, "a.txt")).toEqual({ oldText: "one\ntwo\n", newText: "one\n" });
  expect(brief((await repository.commitDetail(first)).changes)).toHaveLength(3);
  expect(await repository.text(`commit:${first}`, "a.txt")).toEqual({ oldText: null, newText: "one\ntwo\n" });
  await run("restore", "a.txt");
  await run("switch", "--quiet", "--create", "side", first);
  put("c.txt", "c\n");
  await repository.commit({ message: "Add c", paths: null });
  await repository.switchTo("main", false);
  await repository.merge("refs/heads/side");
  const merge = await repository.commitDetail(await run("rev-parse", "HEAD"));
  expect(merge).toMatchObject({ subject: "Merge branch 'side'", parents: [second, await run("rev-parse", "side")] });
  expect(brief(merge.changes)).toEqual(["new c.txt +1 -0"]);
});

test("a commit is brought here or taken back, and one that conflicts leaves everything as it was", async () => {
  const repository = await twoSides();
  const before = await run("rev-parse", "HEAD");
  put("src/b.txt", "not committed\n");
  const side = await run("rev-parse", "side");
  await expect(repository.merge("refs/heads/side")).rejects.toThrow("Conflicts in 1 file. Nothing was changed");
  await expect(repository.cherryPick(side)).rejects.toThrow("Nothing was changed");
  // What it takes back was changed since.
  await expect(repository.revert(await run("rev-parse", "HEAD~1"))).rejects.toThrow();
  expect([await run("rev-parse", "HEAD"), read("a.txt"), read("src/b.txt")]).toEqual([
    before,
    "main\n",
    "not committed\n",
  ]);
  expect(brief((await repository.status()).uncommitted)).toEqual(["changed src/b.txt +1 -1"]);
  await repository.cherryPick(await run("rev-parse", "side~1"));
  expect(read("c.txt")).toBe("c\n");
  // It is here already. That is no conflict, and nothing stays open.
  await expect(repository.cherryPick(await run("rev-parse", "side~1"))).rejects.toThrow("already");
  await repository.revert(await run("rev-parse", "HEAD"));
  expect(existsSync(join(top, "c.txt"))).toBe(false);
  expect(await run("log", "-1", "--format=%s")).toBe('Revert "Add c"');
});

test("a merge the person has begun is not taken back by another one", async () => {
  const repository = await twoSides();
  await run("merge", "side").catch(() => {});
  await expect(repository.merge("refs/heads/side")).rejects.toThrow("not finished");
  put("a.txt", "resolved\n");
  await run("add", "a.txt");
  // Git would make the merge without the rest of it, or forget that there is one.
  const part: GitPart = { path: "a.txt", version: "", blocks: [{ old: [0, 1], new: [0, 1] }] };
  await expect(repository.commit({ message: "Part", paths: [], parts: [part] })).rejects.toThrow("not finished");
  await expect(repository.stash("", null)).rejects.toThrow("not finished");
  expect((await repository.status()).uncommitted.files).toMatchObject([{ path: "a.txt" }, { path: "c.txt" }]);
});

test("a remote's branch is asked for, and gets one here that follows it", async () => {
  await firstCommit();
  await withRemote();
  const repository = await open();
  await repository.push();
  await git(home, ["clone", "--quiet", "remote.git", "other"]);
  const other = (await Repository.of(join(home, "other")))!;
  await other.switchTo("team/theirs", true);
  await other.push();
  const before = await repository.status();
  expect(before.remoteBranches).toEqual(["origin/main"]);
  await repository.fetch();
  const after = await repository.status();
  expect(after.remoteBranches.toSorted()).toEqual(["origin/main", "origin/team/theirs"]);
  expect(after.refs).not.toBe(before.refs);
  await repository.switchToRemote("origin/team/theirs");
  expect(await repository.status()).toMatchObject({ branch: "team/theirs", ahead: 0, behind: 0 });
  expect(await run("rev-parse", "--abbrev-ref", "@{upstream}")).toBe("origin/team/theirs");
  // The one here stays as it is.
  await repository.switchToRemote("origin/main");
  expect((await repository.status()).branch).toBe("main");
  // One that starts there is not pushed there.
  await repository.switchTo("mine", true, "refs/remotes/origin/team/theirs");
  await expect(run("rev-parse", "--abbrev-ref", "@{upstream}")).rejects.toThrow("no upstream");
});

test("a branch is only deleted when its commits are somewhere else", async () => {
  const repository = await twoSides();
  await repository.switchTo("same", true);
  await repository.switchTo("main", false);
  await repository.deleteBranch("same");
  await expect(repository.deleteBranch("side")).rejects.toThrow("not fully merged");
  expect((await repository.status()).branches.toSorted()).toEqual(["main", "side"]);
});

test("a change to a file or by a Git command is seen, and looking changes nothing", async () => {
  await firstCommit();
  const heard: GitStatus[] = [];
  const until = async (is: (status: GitStatus) => boolean) => {
    for (let i = 0; i < 100 && !heard.some(is); i++) await Bun.sleep(50);
    expect(heard.some(is)).toBe(true);
  };
  const watch = new RepositoryWatch(await open(), (status) => heard.push(status), 200);
  try {
    await watch.look();
    // The system may take a while to begin watching, and says nothing when it does.
    const again = setInterval(() => put("a.txt", `seen ${performance.now()}\n`), 400);
    await until(({ uncommitted }) => uncommitted.total === 1).finally(() => clearInterval(again));
    await run("switch", "--quiet", "--create", "elsewhere");
    await until(({ branch }) => branch === "elsewhere");
    await run("commit", "--quiet", "--all", "--message=done");
    await until(({ branch, uncommitted }) => branch === "elsewhere" && uncommitted.total === 0);
    for (const text of ["one", "two"]) {
      put("a.txt", text);
      await run("stash", "push", "--quiet");
    }
    await until(({ stashes }) => stashes.length === 2);
    // Only a log says so.
    await run("stash", "drop", "--quiet", "stash@{1}");
    await until(
      ({ stashes, branch }) => branch === "elsewhere" && stashes.length === 1 && heard.at(-1)!.stashes.length === 1,
    );
    const count = heard.length;
    await Bun.sleep(1000);
    expect(heard.length).toBe(count);
  } finally {
    watch.stop();
  }
});

test("a second worktree is watched where its branch is kept", async () => {
  await firstCommit();
  await run("worktree", "add", "--quiet", "../second");
  const second = (await Repository.of(join(home, "second")))!;
  expect(second.folders).toEqual([join(home, "second"), join(top, ".git/worktrees/second"), join(top, ".git")]);
  expect((await second.status()).branch).toBe("second");
});

test("what Git says is cut to what went wrong", () => {
  expect(
    explain("To example.com\n ! [rejected] main -> main (fetch first)\nerror: failed to push\nhint: pull first\n"),
  ).toBe("! [rejected] main -> main (fetch first)\nfailed to push");
  expect(explain("On branch main\nnothing to commit, working tree clean\n")).toBe(
    "On branch main\nnothing to commit, working tree clean",
  );
});
