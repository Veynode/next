import { afterEach, beforeEach, expect, test } from "bun:test";
import type { GitChanges, GitStatus } from "../git";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
  await repository.commit("First", ["a.txt"]);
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
  await repository.commit("-m is no option\n\n# nor is this a comment", ["a.txt", "*.txt", "gone.txt"]);
  expect((await run("show", "--no-renames", "--name-status", "--format=")).split("\n")).toEqual([
    "A\t*.txt",
    "M\ta.txt",
    "D\tgone.txt",
  ]);
  expect(await run("log", "-1", "--format=%s")).toBe("-m is no option");
  expect(await run("diff", "--cached", "--name-only")).toBe("src/b.txt");
  await repository.commit("The rest", null);
  expect((await repository.status()).uncommitted.total).toBe(0);
  await expect(repository.commit("Nothing", null)).rejects.toThrow("nothing to commit");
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
  await repository.commit("Three", ["a.txt"]);
  await run("switch", "--quiet", "main");
  put("later.txt", "on main\n");
  await repository.commit("Later", null);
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
  await other.commit("Theirs", null);
  await other.push();
  put("mine.txt", "m\n");
  await repository.commit("Mine", null);
  expect(await repository.status()).toMatchObject({ ahead: 1 });
  await expect(repository.push()).rejects.toThrow("rejected");
  await expect(repository.pull()).rejects.toThrow();
  await run("reset", "--quiet", "--hard", "HEAD~1");
  await repository.pull();
  expect(read("theirs.txt")).toBe("t\n");
});

test("a branch that follows one of another name is not pushed to that", async () => {
  await firstCommit();
  await withRemote();
  const repository = await open();
  await repository.push();
  await run("switch", "--quiet", "--create", "feature", "--track", "origin/main");
  put("a.txt", "f\n");
  await repository.commit("Feature", null);
  await expect(repository.push()).rejects.toThrow("upstream branch");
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
  await repository.commit("Theirs", null);
  await repository.switchTo("main", false);
  put("a.txt", "ours\n");
  await repository.commit("Ours", null);
  await run("merge", "theirs").catch(() => {});
  expect((await repository.status()).uncommitted.files).toMatchObject([{ path: "a.txt", kind: "conflict" }]);
  await expect(repository.commit("Merge", null)).rejects.toThrow("conflicts");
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
