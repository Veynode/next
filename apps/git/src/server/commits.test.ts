import { expect, test } from "bun:test";
import type { GitPart } from "../git";
import { chmodSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { endOurs, git } from "./command";
import { eachInItsOwn, brief, firstCommit, home, open, put, read, run, top, withRemote } from "./for-tests";

eachInItsOwn();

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

test("what is committed is what is listed: a file taken out of Git, one with a folder in its place, another spelling", async () => {
  await firstCommit();
  put(".env", "SECRET=old\n");
  put("lib", "a file\n");
  put("Read.md", "r\n");
  await run("add", "--all");
  await run("commit", "--quiet", "--message=second");
  put(".env", "SECRET=new\n");
  put(".gitignore", ".env\n");
  await run("rm", "--quiet", "--cached", ".env", "lib");
  rmSync(join(top, "lib"));
  mkdirSync(join(top, "lib"));
  put("lib/one.txt", "1\n");
  await run("mv", "Read.md", "read.md");
  // Another repository is not one of the files here.
  mkdirSync(join(top, "other"));
  await git(join(top, "other"), ["init", "--quiet"]);
  put("other/o.txt", "o\n");
  const repository = await open();
  await expect(repository.discard("lib")).rejects.toThrow("is a folder now");
  const listed = [".env", ".gitignore", "Read.md", "lib", "lib/one.txt", "read.md"];
  expect((await repository.status()).uncommitted.files.map(({ path }) => path)).toEqual(listed);
  await repository.commit({ message: "Chosen", paths: [".env", "Read.md", "read.md", "lib"] });
  const said = () => run("show", "--no-renames", "--name-status", "--format=");
  expect((await said()).split("\n")).toEqual(["D\t.env", "D\tRead.md", "D\tlib", "A\tread.md"]);
  await repository.commit({ message: "The rest", paths: null });
  expect((await said()).split("\n")).toEqual(["A\t.gitignore", "A\tlib/one.txt"]);
  expect(read(".env")).toBe("SECRET=new\n");
});

test("some of the changes in a file leave the ends of its other lines as they are", async () => {
  put("a.txt", "1\r\n2\r\n3\r\n");
  await run("add", "--all");
  await run("commit", "--quiet", "--message=first");
  await run("config", "core.autocrlf", "input");
  put("a.txt", "one\r\n2\r\nthree\r\n");
  const repository = await open();
  const { version } = (await repository.status()).uncommitted.files[0]!;
  const parts: GitPart[] = [{ path: "a.txt", version, blocks: [{ old: [0, 1], new: [0, 1] }] }];
  await repository.commit({ message: "Some", paths: [], parts });
  expect((await git(top, ["show", "HEAD:a.txt"])).toString()).toBe("one\r\n2\r\n3\r\n");
});

test("a file of which Git keeps something else, as with LFS, is only committed as a whole", async () => {
  await run("config", "filter.big.clean", "git hash-object --stdin");
  await run("config", "filter.big.smudge", `cat >/dev/null; cat '${join(home, "big")}'`);
  put(".gitattributes", "*.big filter=big\n");
  // As many lines as Git keeps of it.
  writeFileSync(join(home, "big"), "1\n");
  put("a.big", "1\n");
  await run("add", "--all");
  await run("commit", "--quiet", "--message=first");
  put("a.big", "one\n2\nthree\n");
  const repository = await open();
  const refused = async () => {
    const before = await run("log", "--format=%s");
    const { files } = (await repository.status()).uncommitted;
    const parts: GitPart[] = [{ path: "a.big", version: files[0]!.version, blocks: [{ old: [0, 1], new: [0, 1] }] }];
    for (const work of [
      () => repository.commit({ message: "Some", paths: [], parts }),
      () => repository.stash("Some", [], parts),
    ])
      await expect(work()).rejects.toThrow("a.big can only be taken as a whole");
    expect(await run("log", "--format=%s")).toBe(before);
  };
  await refused();
  // LFS can be told to leave there what Git keeps, until it is asked for the file.
  await run("config", "filter.big.clean", "echo version https://git-lfs.github.com/spec/v1; git hash-object --stdin");
  await run("config", "filter.big.smudge", "cat");
  await repository.commit({ message: "second", paths: null });
  put("a.big", "1\n2\n");
  await refused();
});

test("nobody else stages or commits while a commit is made, and one waits for who is at it", async () => {
  const { repository } = await twoChanges();
  const lock = join(top, ".git/index.lock");
  put(".git/hooks/pre-commit", "#!/bin/sh\nunset GIT_INDEX_FILE\ngit add new.txt 2>refused\ntrue\n");
  chmodSync(join(top, ".git/hooks/pre-commit"), 0o755);
  writeFileSync(lock, "");
  const committed = repository.commit({ message: "Some", paths: ["gone.txt"] });
  await Bun.sleep(0);
  expect(await run("log", "--format=%s")).toBe("first");
  rmSync(lock);
  await committed;
  expect(read("refused")).toContain("index.lock");
  expect(existsSync(lock)).toBe(false);
  expect(await run("diff", "--cached", "--name-only")).toBe("src/b.txt");
  // One of a program like this that was ended with force. No process has this number.
  writeFileSync(lock, "veynode 99999999");
  await repository.commit({ message: "More", paths: ["new.txt"] });
  expect(await run("log", "--format=%s")).toBe("More\nSome\nfirst");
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
  await expect(repository.stash("", ["README"])).rejects.toThrow("Nothing was stashed");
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
  await refused("Conflicts in 1 file");
  await run("restore", "a.txt");
  // Git would bring the others back, and then say that this one is there.
  put("new.txt", "mine\n");
  await refused("1 file would be overwritten");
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

test("only what the person saw is discarded", async () => {
  await firstCommit();
  const repository = await open();
  const seen = async (path: string) =>
    (await repository.status()).uncommitted.files.find((file) => file.path === path)!.version;
  put("a.txt", "one\n");
  const version = await seen("a.txt");
  put("a.txt", "one\nan hour of an agent's work\n");
  await expect(repository.discard("a.txt", version)).rejects.toThrow("a.txt has changed meanwhile");
  await repository.discard("a.txt", await seen("a.txt"));
  expect(read("a.txt")).toBe("one\ntwo\n");

  // Without its commit the file is a new one, which would be deleted.
  put("src/b.txt", "B\n");
  await run("commit", "--quiet", "--all", "--message=second");
  put("src/b.txt", "changed\n");
  const before = await seen("src/b.txt");
  await run("reset", "--quiet", "--soft", "HEAD^");
  await expect(repository.discard("src/b.txt", before)).rejects.toThrow("changed meanwhile");

  // Where the disk takes both spellings for one file, it is there under the other one.
  await run("config", "core.ignorecase", "true");
  await run("mv", "a.txt", "A.txt");
  put("A.txt", "work\n");
  await expect(repository.discard("a.txt")).rejects.toThrow("a.txt is A.txt now");
  expect(read("A.txt")).toBe("work\n");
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

test("some of the changes in a file are put aside, and come back beside the others", async () => {
  const { repository, first } = await twoChanges();
  const before = brief((await repository.status()).uncommitted);
  await repository.stash("Some", ["new.txt", "gone.txt"], [first]);
  const { uncommitted, stashes } = await repository.status();
  expect(brief(uncommitted)).toEqual(["changed a.txt +1 -1", "changed src/b.txt +1 -1"]);
  expect([read("a.txt"), read("gone.txt"), existsSync(join(top, "new.txt"))]).toEqual([
    "1\n2\n3\n4\nfive\n",
    "x\n",
    false,
  ]);
  expect(stashes).toMatchObject([{ message: "Some", branch: "main" }]);
  const { hash } = stashes[0]!;
  expect(brief((await repository.stashDetail(hash)).changes)).toEqual([
    "changed a.txt +1 -1",
    "deleted gone.txt +0 -1",
    "new new.txt +1 -0",
  ]);
  // Git can read it like its own.
  expect(await run("stash", "list", "--format=%gs")).toBe("On main: Some");
  await repository.unstash(hash, true);
  expect(brief((await repository.status()).uncommitted)).toEqual(before);
  expect(read("a.txt")).toBe("one\n2\n3\n4\nfive\n");
  expect(statSync(join(top, "a.txt")).mode & 0o111).toBe(0o111);

  await expect(repository.stash("Late", [], [first])).rejects.toThrow("a.txt has changed meanwhile");
  expect((await repository.status()).stashes).toEqual([]);
});

test("lines that Git could not bring back beside the others are not put aside", async () => {
  const { repository, first } = await twoChanges();
  put("a.txt", "one\ntwo\n3\n4\nfive\n");
  const { files } = (await repository.status()).uncommitted;
  const { version } = files.find(({ path }) => path === "a.txt")!;
  const part = { ...first, version, blocks: [{ old: [0, 1], new: [0, 1] }] } as typeof first;
  await expect(repository.stash("One of two", ["new.txt"], [part])).rejects.toThrow("next to changes that stay");
  expect([read("a.txt"), read("new.txt")]).toEqual(["one\ntwo\n3\n4\nfive\n", "n\n"]);
  expect((await repository.status()).stashes).toEqual([]);
});

test("who puts files aside hears that the stash was made when not all of them can be taken away", async () => {
  await firstCommit();
  put("a.txt", "mine\n");
  put("src/b.txt", "mine\n");
  const repository = await open();
  for (const paths of [["a.txt", "src/b.txt"], null]) {
    chmodSync(join(top, "src"), 0o555);
    await expect(repository.stash("Mine", paths)).rejects.toThrow("The stash was made, and has all that you chose");
    chmodSync(join(top, "src"), 0o755);
    const [stash] = (await repository.status()).stashes;
    expect(await run("show", `${stash!.hash}:a.txt`)).toBe("mine");
    await run("reset", "--quiet", "--hard");
    await repository.unstash(stash!.hash, true);
  }
});

test("a stash that cannot be made to its end has everything, and takes nothing away", async () => {
  await run("config", "filter.big.clean", "sed 's/^REAL/PTR/'");
  await run("config", "filter.big.smudge", `test ! -e '${join(home, "offline")}' && sed 's/^PTR/REAL/'`);
  await run("config", "filter.big.required", "true");
  put(".gitattributes", "*.big filter=big\n");
  put("m.big", "REAL 1\n2\n3\nREAL 4\n");
  put("n.big", "REAL\n");
  put("a.txt", "a\n");
  await run("add", "--all");
  await run("commit", "--quiet", "--message=first");
  put("m.big", "REAL one\n2\n3\nREAL four\n");
  put("n.big", "REAL, mine\n");
  put("a.txt", "mine\n");
  put("z.txt", "new\n");
  const repository = await open();
  const partOf = async () => {
    const { files } = (await repository.status()).uncommitted;
    const { version } = files.find(({ path }) => path === "m.big")!;
    return { path: "m.big", version, blocks: [{ old: [0, 1], new: [0, 1] }] } as GitPart;
  };
  // The lines that come back are as they are here, not as Git keeps them.
  await repository.stash("Some", [], [await partOf()]);
  expect(read("m.big")).toBe("REAL 1\n2\n3\nREAL four\n");
  await repository.unstash((await repository.status()).stashes[0]!.hash, true);

  const part = await partOf();
  writeFileSync(join(home, "offline"), "");
  await expect(repository.stash("Whole", ["a.txt", "n.big", "z.txt"], [part])).rejects.toThrow();
  expect([read("a.txt"), read("m.big"), read("n.big"), read("z.txt")]).toEqual([
    "mine\n",
    "REAL one\n2\n3\nREAL four\n",
    "REAL, mine\n",
    "new\n",
  ]);
});

test("hooks can use patterns, and what one adds to a commit is not taken back by the next", async () => {
  await firstCommit();
  put("b.js", "debugger\n");
  await run("add", "b.js");
  const hook = join(top, ".git/hooks/pre-commit");
  writeFileSync(hook, '#!/bin/sh\ntest -z "$(git diff --cached --name-only -- "*.js")" || exit 1\n', { mode: 0o755 });
  const repository = await open();
  await expect(repository.commit({ message: "With it", paths: ["b.js"] })).rejects.toThrow();
  writeFileSync(hook, "#!/bin/sh\necho made > made.txt\ngit add made.txt\n", { mode: 0o755 });
  put("a.txt", "one\n");
  await repository.commit({ message: "And what is made of it", paths: ["a.txt"] });
  expect(await run("show", "--name-only", "--format=")).toBe("a.txt\nmade.txt");
  expect(await run("status", "--porcelain")).toBe("A  b.js");
  await withRemote();
  writeFileSync(join(top, ".git/hooks/pre-push"), '#!/bin/sh\ngit ls-files -- "*.txt" > ../seen\n', { mode: 0o755 });
  await repository.push();
  expect(read("../seen")).toContain("a.txt");
});

test("an amend takes no commit off the branch that its log does not have, or that is made again just as it was", async () => {
  await firstCommit();
  for (const message of ["second", "third"]) {
    put("a.txt", message);
    await run("add", "a.txt");
    const made = await run("commit-tree", await run("write-tree"), "-p", "HEAD", "-m", message);
    writeFileSync(join(top, ".git/refs/heads/main"), `${made}\n`);
  }
  const repository = await open();
  const amend = async (message: string) =>
    repository.commit({ message, paths: [], amend: await run("rev-parse", "HEAD") });
  await amend("Third");
  await amend("Third");
  expect(await run("log", "--format=%s")).toBe("Third\nsecond\nfirst");
});

test("a hook that makes a commit of its own after one, or puts more into it, takes nothing back", async () => {
  await firstCommit();
  const hook = join(top, ".git/hooks/post-commit");
  const log = "date >> log.txt; git add log.txt";
  writeFileSync(hook, `#!/bin/sh\nrm "$0"\n${log}; git commit --quiet --message=Log\n`, { mode: 0o755 });
  const repository = await open();
  put("a.txt", "one\n");
  await repository.commit({ message: "Mine", paths: ["a.txt"] });
  expect(await run("log", "--format=%s")).toBe("Log\nMine\nfirst");
  expect(await run("status", "--porcelain")).toBe("");
  writeFileSync(hook, `#!/bin/sh\nrm "$0"\n${log}; git commit --quiet --amend --no-edit\n`, { mode: 0o755 });
  put("a.txt", "two\n");
  const amend = await run("rev-parse", "HEAD");
  await repository.commit({ message: "Better", paths: ["a.txt"], amend });
  expect(await run("log", "--format=%s")).toBe("Better\nMine\nfirst");
  expect(await run("show", "--name-only", "--format=")).toBe("a.txt\nlog.txt");
  expect(await run("status", "--porcelain")).toBe("");
  // On another branch, and back.
  await run("branch", "pages");
  const page = `${log}; git commit --quiet --message=Page`;
  writeFileSync(hook, `#!/bin/sh\nrm "$0"\ngit switch --quiet pages; ${page}; git switch --quiet main\n`, {
    mode: 0o755,
  });
  const last = await run("rev-parse", "HEAD");
  await repository.commit({ message: "Best", paths: [], amend: last });
  expect(await run("log", "--format=%s")).toBe("Best\nMine\nfirst");
  expect(await run("log", "-1", "--format=%s", "pages")).toBe("Page");
});

test("nobody waits for what a hook leaves running", async () => {
  await firstCommit();
  // It goes on until the test has seen that it was not waited for.
  const hook = "#!/bin/sh\n(while [ ! -e ../seen ]; do sleep 0.1; done; echo over > ../over) &\n";
  writeFileSync(join(top, ".git/hooks/post-commit"), hook, { mode: 0o755 });
  put("a.txt", "one\n");
  await (await open()).commit({ message: "Mine", paths: null });
  expect(existsSync(join(home, "over"))).toBe(false);
  writeFileSync(join(home, "seen"), "");
  while (!existsSync(join(home, "over"))) await Bun.sleep(20);
});

test("a commit whose hook takes too long when the program ends is not made, and the folder is free", async () => {
  await firstCommit();
  writeFileSync(join(top, ".git/hooks/pre-commit"), "#!/bin/sh\ntouch ../begun\nexec sleep 30\n", { mode: 0o755 });
  put("a.txt", "one\n");
  const repository = await open();
  const made = repository.commit({ message: "Mine", paths: null }).catch((error: Error) => error.message);
  while (!existsSync(join(home, "begun"))) await Bun.sleep(20);
  endOurs();
  expect(await made).toContain("was stopped");
  expect([await run("log", "--format=%s"), existsSync(join(top, ".git/index.lock"))]).toEqual(["first", false]);
  // One that was ended with force left its lock.
  const { pid, exited } = Bun.spawn(["true"]);
  await exited;
  writeFileSync(join(top, ".git/index.lock"), `veynode ${pid}`);
  await repository.status();
  await run("add", "a.txt");
});

test("what a sparse checkout leaves out comes back from a stash, and is committed as it is staged", async () => {
  await firstCommit();
  put("src/b.txt", "B\n");
  await run("commit", "--quiet", "--all", "--message=second");
  await run("sparse-checkout", "set", "--no-cone", "/*.txt");
  mkdirSync(join(top, "src"), { recursive: true });
  put("src/new.txt", "new\n");
  const repository = await open();
  await repository.stash("", null);
  expect(existsSync(join(top, "src/new.txt"))).toBe(false);
  await repository.unstash((await repository.status()).stashes[0]!.hash, true);
  expect(read("src/new.txt")).toBe("new\n");
  await run("reset", "--quiet", "--soft", "HEAD^");
  await repository.commit({ message: "Again", paths: ["src/b.txt"] });
  expect(await run("show", "HEAD:src/b.txt")).toBe("B");
  // One that is gone in a stash is gone here too, though there is none in this folder anyway.
  await run("sparse-checkout", "disable");
  await run("clean", "--quiet", "--force", "-d");
  rmSync(join(top, "src/b.txt"));
  await run("stash", "push", "--quiet");
  await run("sparse-checkout", "set", "--no-cone", "/*.txt");
  await repository.unstash((await repository.status()).stashes[0]!.hash, true);
  expect(await run("status", "--porcelain")).toBe("D src/b.txt");
});

test("a commit that an agent makes at the same moment is not taken back", async () => {
  await firstCommit();
  // Git asks for this when it has read the folder's index, and before it looks for the last commit.
  const hook = join(top, ".git/hooks/pre-commit");
  writeFileSync(
    hook,
    '#!/bin/sh\nrm "$0"\nunset GIT_INDEX_FILE\ngit update-ref HEAD $(git commit-tree -p HEAD -m Theirs HEAD^{tree})\n',
    { mode: 0o755 },
  );
  put("a.txt", "one\n");
  const repository = await open();
  await expect(repository.commit({ message: "Mine", paths: ["a.txt"] })).rejects.toThrow("a newer commit by now");
  expect(await run("log", "--format=%s")).toBe("Theirs\nfirst");
  expect(brief((await repository.status()).uncommitted)).toEqual(["changed a.txt +0 -1"]);
});
