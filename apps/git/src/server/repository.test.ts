import { expect, test } from "bun:test";
import type { GitStatus } from "../git";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { explain, git } from "./command";
import { eachInItsOwn, brief, firstCommit, home, open, put, read, run, top, withRemote } from "./for-tests";
import { Repository } from "./repository";
import { RepositoryWatch } from "./watch";

eachInItsOwn();

test("a folder outside a repository has none, and one of Veynode's own does not take the one around it", async () => {
  expect(await Repository.of(home)).toBeNull();
  expect(await (await Repository.of(join(top, "src")))?.status()).toMatchObject({ top, folder: "src/" });
  expect(await (await open()).status()).toMatchObject({ top, folder: "" });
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

test("only the files that differ are compared, and none of them is missed", async () => {
  put("two words *.txt", "x\n");
  await firstCommit();
  await run("switch", "--quiet", "--create", "feature");
  put("a.txt", "three\n");
  put("src/b.txt", "c\n");
  await run("commit", "--quiet", "--all", "--message=on the branch");
  // As on the main branch again, but not committed.
  put("a.txt", "one\ntwo\n");
  put("two words *.txt", "y\n");
  await run("rm", "--quiet", "gone.txt");
  const { uncommitted, wholeBranch } = await (await open()).status();
  const both = ["deleted gone.txt +0 -1", "changed two words *.txt +1 -1"];
  expect(brief(uncommitted)).toEqual(["changed a.txt +2 -1", ...both]);
  expect(brief(wholeBranch!)).toEqual([both[0]!, "changed src/b.txt +1 -1", both[1]!]);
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
  await expect(repository.pull()).rejects.toThrow("main and origin/main both have new commits");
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
  expect(status).toMatchObject({ upstream: "origin/main", ahead: 1, behind: 1, wasHere: true });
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
  expect(await repository.status()).toMatchObject({ ahead: 1, behind: 2, wasHere: false });
  await expect(repository.forcePush()).rejects.toThrow("never here. Nothing was pushed");
  expect(await there()).toBe("Theirs\nBetter\n");
});

test("a branch that follows one of another name is not pushed to that, but to one of its own when asked", async () => {
  await firstCommit();
  await withRemote();
  const repository = await open();
  await repository.push();
  await run("switch", "--quiet", "--create", "feature", "--track", "origin/main");
  put("a.txt", "f\n");
  await repository.commit({ message: "Feature", paths: null });
  await expect(repository.push()).rejects.toThrow("This branch follows another one, origin/main");
  await expect(repository.forcePush()).rejects.toThrow("none of its name");
  await repository.push("feature", true);
  expect(await repository.status()).toMatchObject({ upstream: "origin/feature", ahead: 0, behind: 0 });
  expect(await run("rev-parse", "origin/main")).toBe(await run("rev-parse", "main"));
  // One made here follows none, also where Git is told to have it follow the one it starts from.
  await run("config", "branch.autoSetupMerge", "always");
  await repository.switchTo("another", true);
  expect((await repository.status()).upstream).toBeNull();
});

test("a hook of a push runs in the locale of the person", async () => {
  await firstCommit();
  await withRemote();
  const hook = `#!/bin/sh\n[ "$LC_ALL" = "${process.env.LC_ALL ?? ""}" ]\n`;
  writeFileSync(join(top, ".git/hooks/pre-push"), hook, { mode: 0o755 });
  const repository = await open();
  await repository.push();
  await repository.forcePush();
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

test("what Git ignores is told from what it may show", async () => {
  put(".gitignore", "dist\n*.log\n");
  put("kept.log", "in a commit all the same\n");
  mkdirSync(join(top, "dist"));
  put("dist/kept.txt", "this too\n");
  await run("add", "--force", "--all");
  await firstCommit();
  const repository = await open();
  const inside = Array.from({ length: 1000 }, (_, i) => `apps/web/dist/${i % 100}/${i}.js`);
  mkdirSync(join(top, "apps/web/dist"), { recursive: true });
  expect(await repository.ignores(["dev.log", "dist/new.txt"])).toBe(true);
  expect(await repository.ignores(inside)).toBe(true);
  // With as many further out as are asked about at once.
  mkdirSync(join(top, "apps/dist"));
  expect(await repository.ignores([...inside.map((path) => path.replace("web/", "")), ...inside])).toBe(true);
  for (const path of ["a.txt", "new.txt", "kept.log", "dist/kept.txt", "apps/web/new.ts"])
    expect(await repository.ignores([path, ...inside])).toBe(false);
  // It ignores itself, and with it goes what was seen before.
  mkdirSync(join(top, "own"));
  put("own/.gitignore", "*\n");
  expect(await repository.ignores(["own/new.txt"])).toBe(true);
  expect(await repository.ignores(["own/.gitignore"])).toBe(false);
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
  expect(
    explain(
      "error: Your local changes to the following files would be overwritten by checkout:\n\ta.txt\n\tb.txt\n" +
        "Please commit your changes or stash them before you switch branches.\nAborting\n",
    ),
  ).toBe("Your local changes to the following files would be overwritten by checkout:\na.txt\nb.txt");
  // These lines alone say nothing of the reason.
  const failed = "error: failed to push some refs to 'example.com'\n";
  expect(explain(`$ lint\nsrc/a.ts:3 no-unused-vars\nerror: script "lint" exited with code 1\n`)).toBe(
    '$ lint\nsrc/a.ts:3 no-unused-vars\nscript "lint" exited with code 1',
  );
  expect(
    explain(
      `remote: \nremote: A secret in a.txt        \nTo example.com\n ! [remote rejected] main -> main (hook declined)\n${failed}`,
    ),
  ).toBe(
    "A secret in a.txt\n! [remote rejected] main -> main (hook declined)\nfailed to push some refs to 'example.com'",
  );
  expect(
    explain(
      "ssh: connect to host example.com port 22: Connection refused\nfatal: Could not read from remote repository.\n\n" +
        "Please make sure you have the correct access rights\nand the repository exists.\n",
    ),
  ).toBe("ssh: connect to host example.com port 22: Connection refused\nCould not read from remote repository.");
  expect(explain(failed, "2 of 10 tests failed\n")).toBe(
    "2 of 10 tests failed\nfailed to push some refs to 'example.com'",
  );
  // A hook may have said it on either, or have had nothing against it.
  const script = 'error: script "lint" exited with code 1\n';
  expect(explain(`$ lint\n${script}${failed}`, "src/a.ts:3 no-unused-vars\n")).toBe(
    "$ lint\nsrc/a.ts:3 no-unused-vars\nscript \"lint\" exited with code 1\nfailed to push some refs to 'example.com'",
  );
  const declined = "! [remote rejected] main -> main (hook declined)";
  expect(explain(`remote: A secret in a.txt\n${declined}\n${failed}`, "10 of 10 tests passed\n")).toBe(
    `A secret in a.txt\n${declined}\nfailed to push some refs to 'example.com'`,
  );
  expect(explain("On branch main\nnothing to commit, working tree clean\n")).toBe(
    "On branch main\nnothing to commit, working tree clean",
  );
});
