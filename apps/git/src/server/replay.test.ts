import { expect, test } from "bun:test";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { git } from "./command";
import { brief, eachInItsOwn, home, open, put, read, run, top } from "./for-tests";
import { Repository } from "./repository";

eachInItsOwn();

/** Ten lines, so that a change at one end does not meet one at the other. */
const lines = (first: string, last: string) => [first, ..."2345678", last, ""].join("\n");

async function commit(message: string, files: Record<string, string>, who = "Veynode"): Promise<string> {
  for (const [path, text] of Object.entries(files)) put(path, text);
  await run("add", "--", ...Object.keys(files));
  await git(top, ["commit", "--quiet", `--message=${message}`, `--author=${who} <${who}@example.com>`], {
    env: { GIT_AUTHOR_DATE: "@1700000000 +0530" },
  });
  return run("rev-parse", "HEAD");
}

const subjects = async (ref = "HEAD") => (await run("log", "--format=%s", ref)).split("\n");
/** All that must be as before when something was refused. */
const everything = async () =>
  [await run("rev-parse", "HEAD"), await run("status", "--porcelain", "--branch"), await run("diff", "HEAD")].join(
    "\n",
  );

/** `main` and `work`, which have each gone on from the first commit. */
async function twoBranches() {
  const first = await commit("first", { "a.txt": lines("1", "9"), "b.txt": "b\n" });
  await run("switch", "--quiet", "--create", "work");
  await commit("Wörk\n\nIts body\n\n# not a comment", { "a.txt": lines("one", "9") }, "Somebody");
  await commit("both", { "b.txt": "B\n" });
  const last = await commit("last", { "c.txt": "c\n" });
  await run("switch", "--quiet", "main");
  await commit("both, elsewhere", { "b.txt": "B\n" });
  await commit("main", { "a.txt": lines("1", "nine") });
  await run("switch", "--quiet", "work");
  return { repository: await open(), first, last };
}

test("a branch is made again on another one, and what is not committed stays", async () => {
  const { repository } = await twoBranches();
  put("b.txt", "not committed\n");
  put("new.txt", "n\n");
  await run("add", "b.txt");
  const { to: tip } = await repository.rebase("refs/heads/main");
  // What `main` has too comes only once.
  expect(await subjects()).toEqual(["last", "Wörk", "main", "both, elsewhere", "first"]);
  expect(await run("rev-parse", "work")).toBe(tip);
  expect(await run("log", "-1", "--format=%an %ad%n%B", "--date=raw", "HEAD~1")).toBe(
    "Somebody 1700000000 +0530\nWörk\n\nIts body\n\n# not a comment",
  );
  expect(read("a.txt")).toBe(lines("one", "nine"));
  expect(await run("status", "--porcelain")).toBe("M  b.txt\n?? new.txt");
  await expect(repository.rebase("refs/heads/main")).rejects.toThrow("has all of that one already");
  // The other one has nothing of its own then: it only goes on.
  await run("switch", "--quiet", "--force", "main");
  expect(await repository.rebase("refs/heads/work")).toMatchObject({ to: tip });
});

test("a rebase that does not fit changes nothing, and says at which commit", async () => {
  const { repository } = await twoBranches();
  const commits = await commit("against main", { "a.txt": lines("one", "neun") });
  put("new.txt", "n\n");
  const before = await everything();
  await expect(repository.rebase("refs/heads/main")).rejects.toThrow(
    "Conflicts in 1 file at “against main”. Nothing was changed",
  );
  expect(await everything()).toBe(before);
  await repository.edit(commits, "drop", "");
  put("a.txt", lines("mine", "9"));
  const changed = await everything();
  await expect(repository.rebase("refs/heads/main")).rejects.toThrow("Commit or stash what you changed in 1 file");
  expect(await everything()).toBe(changed);
});

test("a commit further back gets another message, goes into the one before it, or goes", async () => {
  const { repository, first, last } = await twoBranches();
  const at = async (back: number) => run("rev-parse", `HEAD~${back}`);
  await repository.edit(await at(2), "reword", "Work\n\nAnother body");
  expect(await subjects()).toEqual(["last", "both", "Work", "first"]);
  expect(await run("log", "-1", "--format=%an %b", "HEAD~2")).toBe("Somebody Another body");
  await repository.edit(await at(1), "squash", "Work and both");
  expect(await subjects()).toEqual(["last", "Work and both", "first"]);
  expect(await run("log", "-1", "--format=%an", "HEAD~1")).toBe("Somebody");
  expect(await run("diff", last, "HEAD")).toBe("");
  await repository.edit(await at(1), "drop", "");
  expect(await subjects()).toEqual(["last", "first"]);
  expect([read("a.txt"), read("b.txt"), read("c.txt")]).toEqual([lines("1", "9"), "b\n", "c\n"]);
  // The first of all has none before it.
  await expect(repository.edit(first, "squash", "One")).rejects.toThrow("no commit before");
  await repository.edit(first, "reword", "The first");
  await repository.edit(await at(0), "squash", "All");
  expect(await subjects()).toEqual(["All"]);
  await expect(repository.edit(await at(0), "drop", "")).rejects.toThrow("the only commit");
  await expect(repository.edit(await run("rev-parse", "main"), "drop", "")).rejects.toThrow("not on this branch");
});

test("commits with a merge after them are left alone", async () => {
  const { repository, last } = await twoBranches();
  await run("merge", "--quiet", "--no-edit", "main");
  const before = await everything();
  await expect(repository.edit(last, "drop", "")).rejects.toThrow("There is a merge");
  await expect(repository.edit(await run("rev-parse", "HEAD"), "reword", "x")).rejects.toThrow("There is a merge");
  expect(await everything()).toBe(before);
});

test("a branch goes back to a commit with the files of now or of then, and forward again", async () => {
  const { repository, first, last } = await twoBranches();
  put("b.txt", "not committed\n");
  const before = await everything();
  await repository.reset(last, first, true);
  expect(brief((await repository.status()).uncommitted)).toEqual([
    "changed a.txt +1 -1",
    "changed b.txt +1 -1",
    "new c.txt +1 -0",
  ]);
  await repository.reset(first, last, true);
  expect(await everything()).toBe(before);

  await expect(repository.reset(last, first, false)).rejects.toThrow("Commit or stash what you changed in 1 file");
  await run("restore", "b.txt");
  put("new.txt", "n\n");
  await repository.reset(last, first, false);
  expect([read("a.txt"), existsSync(join(top, "c.txt"))]).toEqual([lines("1", "9"), false]);
  // The next one would write over a file that Git ignores, and has never seen.
  put(".gitignore", "c.txt\n");
  put("c.txt", "mine\n");
  await expect(repository.reset(first, last, false)).rejects.toThrow("would be overwritten");
  expect([await run("rev-parse", "HEAD"), read("c.txt")]).toEqual([first, "mine\n"]);
  rmSync(join(top, "c.txt"));
  await expect(repository.reset(last, first, false)).rejects.toThrow("There is a newer commit");
  await repository.reset(first, last, false);
  expect(read("c.txt")).toBe("c\n");
  expect(await run("status", "--porcelain")).toBe("?? .gitignore\n?? new.txt");
});

test("what a sparse checkout leaves out is not gone after a reset and back", async () => {
  const first = await commit("first", { "a.txt": "a\n" });
  const last = await commit("last", { "c.txt": "c\n" });
  await run("sparse-checkout", "set", "--no-cone", "/a.txt");
  const repository = await open();
  await repository.reset(last, first, true);
  await repository.reset(first, last, true);
  expect(existsSync(join(top, "c.txt"))).toBe(false);
  expect(brief((await repository.status()).uncommitted)).toEqual([]);
});

test("a commit that a hook or somebody else makes meanwhile is not lost", async () => {
  const { repository, first, last } = await twoBranches();
  // As late as it gets: when the branch is about to move.
  const hook = join(top, ".git/hooks/reference-transaction");
  put(".git/hooks/reference-transaction", '#!/bin/sh\n[ "$1" = prepared ] && exit 1\nexit 0\n');
  await Bun.$`chmod +x ${hook}`.quiet();
  const before = await everything();
  await expect(repository.reset(last, first, false)).rejects.toThrow();
  rmSync(hook);
  expect(await everything()).toBe(before);
  expect(existsSync(join(top, ".git/index.lock"))).toBe(false);
});

test("nothing goes over what Git ignores or is told of: another repository's files, another spelling, a new file", async () => {
  await run("config", "core.ignorecase", "true");
  const first = await commit("first", { "a.txt": "a\n", "names.txt": "names\n", cache: "a file\n" });
  await run("rm", "--quiet", "names.txt", "cache");
  const second = await commit("second", { ".gitignore": "/Names.txt\n/lib\n" });
  const repository = await open();
  const goesBack = () => repository.reset(second, first, false);

  put("Names.txt", "mine");
  // Only where the disk takes both spellings for one file, unlike most on Linux.
  if (existsSync(join(top, "names.txt"))) await expect(goesBack()).rejects.toThrow("1 file here would be overwritten");
  expect(read("Names.txt")).toBe("mine");
  rmSync(join(top, "Names.txt"));

  // The commit has a file where the folder of a new one is.
  mkdirSync(join(top, "cache"));
  put("cache/new.txt", "mine");
  await run("add", "cache/new.txt");
  await expect(goesBack()).rejects.toThrow("Commit or stash what you changed in 1 file first");
  expect(read("cache/new.txt")).toBe("mine");
  await run("rm", "--quiet", "-r", "--force", "cache");

  mkdirSync(join(top, "lib"));
  put("lib/x.c", "theirs\n");
  await run("add", "--force", "lib/x.c");
  const third = await commit("third", { "a.txt": "A\n" });
  await run("rm", "--quiet", "-r", "lib");
  const fourth = await commit("fourth", { "a.txt": "a\n" });
  mkdirSync(join(top, "lib"));
  await git(join(top, "lib"), ["init", "--quiet"]);
  put("lib/x.c", "mine");
  await expect(repository.reset(fourth, third, false)).rejects.toThrow("1 file here would be overwritten");
  expect(read("lib/x.c")).toBe("mine");
});

test("when a file cannot be written, those before it are as they were", async () => {
  await run("config", "filter.broken.clean", "cat");
  await run("config", "filter.broken.smudge", "false");
  await run("config", "filter.broken.required", "true");
  const first = await commit("first", { "a.txt": "a\n", "z.txt": "z\n", "only.txt": "o\n" });
  await run("rm", "--quiet", "only.txt");
  const second = await commit("second", { "a.txt": "A\n", "z.txt": "Z\n" });
  await run("config", "core.attributesFile", join(home, "attributes"));
  writeFileSync(join(home, "attributes"), "only.txt filter=broken\n");
  put("mine.txt", "mine");
  const before = await everything();
  const repository = await open();
  await expect(repository.reset(second, first, false)).rejects.toThrow("Nothing was changed");
  expect(await everything()).toBe(before);
  expect(existsSync(join(top, "only.txt"))).toBe(false);
  writeFileSync(join(home, "attributes"), "");
  await repository.reset(second, first, false);
  expect(read("only.txt") + read("mine.txt")).toBe("o\nmine");
});

test("only the branch that the person saw is moved, committed to or pushed", async () => {
  const { repository, last } = await twoBranches();
  await run("switch", "--quiet", "--create", "agent");
  await expect(repository.rebase("refs/heads/main", "work")).rejects.toThrow("on another branch by now");
  await expect(repository.reset(last, "HEAD~", true, "work")).rejects.toThrow("on another branch by now");
  put("a.txt", "for work\n");
  const seen = "work";
  await expect(repository.commit({ message: "For work", paths: null, on: seen })).rejects.toThrow("another branch");
  await run("restore", "a.txt");
  for (const act of [
    () => repository.push(seen),
    () => repository.forcePush(seen),
    () => repository.merge("refs/heads/main", false, seen),
    () => repository.cherryPick("main", false, seen),
    () => repository.revert("HEAD", false, seen),
  ])
    await expect(act()).rejects.toThrow("on another branch by now");
  expect(await run("rev-parse", "agent", "work")).toBe(`${last}\n${last}`);
});

test("a submodule stays where it is, and is in the way of nothing", async () => {
  const first = await commit("first", { "a.txt": "a\n" });
  mkdirSync(join(top, "lib"));
  await git(join(top, "lib"), ["init", "--quiet"]);
  await git(join(top, "lib"), ["commit", "--quiet", "--allow-empty", "--message=one"]);
  await run("add", "lib");
  const second = await commit("with a submodule", { "a.txt": "A\n" });
  await git(join(top, "lib"), ["commit", "--quiet", "--allow-empty", "--message=two"]);
  await run("add", "lib");
  const third = await commit("a newer one", { "a.txt": "b\n" });
  const repository = await open();
  for (const [from, to] of [
    [third, second],
    [second, first],
    [first, third],
  ] as const) {
    await repository.reset(from, to, false);
    expect(await run("rev-parse", "HEAD")).toBe(to);
  }
  expect(await run("status", "--porcelain")).toBe("");
});

test("a commit made again keeps old letters, and one without a change stays one", async () => {
  await commit("first", { "a.txt": "a\n" });
  await run("switch", "--quiet", "--create", "work");
  await run("commit", "--quiet", "--allow-empty", "--message=empty");
  // As it was before Git: no word of what the bytes are.
  const tree = await run("rev-parse", "HEAD^{tree}");
  const old = Buffer.from(
    `tree ${tree}\nparent ${await run("rev-parse", "HEAD")}\nauthor J\xfcrgen <j@example.com> 1700000000 +0100\n` +
      "committer J <j@example.com> 1700000000 +0100\n\nGr\xfc\xdfe\n",
    "latin1",
  );
  const hash = (await git(top, ["hash-object", "-t", "commit", "-w", "--stdin"], { input: old })).toString().trim();
  await run("reset", "--quiet", "--hard", hash);
  await run("switch", "--quiet", "main");
  await run("commit", "--quiet", "--allow-empty", "--message=empty, elsewhere");
  await run("switch", "--quiet", "work");
  await (await open()).rebase("refs/heads/main");
  expect(await run("log", "--format=%an: %s")).toBe(
    "Jürgen: Grüße\nVeynode: empty\nVeynode: empty, elsewhere\nVeynode: first",
  );
});

test("the oldest commit of a clone without the others is not made again", async () => {
  await commit("first", { "a.txt": "a\n" });
  await commit("second", { "a.txt": "b\n" });
  await git(home, ["clone", "--quiet", "--depth=1", `file://${top}`, "shallow"]);
  const repository = (await Repository.of(join(home, "shallow")))!;
  const hash = await run("rev-parse", "HEAD");
  await expect(repository.edit(hash, "reword", "Another")).rejects.toThrow("are not here");
  await expect(repository.commit({ message: "Another", paths: [], amend: hash })).rejects.toThrow("are not here");
});
