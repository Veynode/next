import { expect, test } from "bun:test";
import type { GitPart } from "../git";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { git } from "./command";
import { eachInItsOwn, brief, firstCommit, home, open, put, read, run, setTop, top, withRemote } from "./for-tests";
import { Repository } from "./repository";

eachInItsOwn();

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
  expect(await found({ path: "moved.txt" }, 1, 1)).toEqual(["first"]);
  // One that is only on another branch.
  await run("switch", "--quiet", "--create", "other");
  await run("commit", "--quiet", "--allow-empty", "--message=Elsewhere");
  const elsewhere = (await run("rev-parse", "HEAD")).slice(0, 8);
  await run("switch", "--quiet", "main");
  expect(await found({ query: elsewhere })).toEqual([]);
  // Of all branches the list does not say by itself which commits the one here has.
  const ofAll = async (of: { query?: string; path?: string }) =>
    (await repository.log({ ref: null, ...of }, 0, 10)).commits.map(({ subject, isOwn }) => [subject, isOwn]);
  expect(await ofAll({ query: "veynode" })).toEqual(
    expect.arrayContaining([
      ["Elsewhere", undefined],
      ["Second", true],
      ["first", true],
    ]),
  );
  expect(await ofAll({ path: "src/b.txt" })).toEqual([
    ["Second", true],
    ["first", true],
  ]);
});

test("who asks who wrote a file that a branch does not have hears that", async () => {
  await firstCommit();
  await expect((await open()).blame("nowhere.txt", "refs/heads/main")).rejects.toThrow("This branch does not have");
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

test("what is not committed in a file that is in conflict is not taken back with the rest", async () => {
  await firstCommit();
  const repository = await open();
  put("a.bin", "\0one\n");
  await repository.commit({ message: "Picture", paths: null });
  const first = await run("rev-parse", "HEAD");
  await repository.switchTo("side", true);
  put("a.bin", "\0side\n");
  rmSync(join(top, "gone.txt"));
  await repository.commit({ message: "Side", paths: null });
  const side = await run("rev-parse", "HEAD");
  await repository.switchTo("main", false);
  put("a.bin", "\0main\n");
  put("gone.txt", "main\n");
  await repository.commit({ message: "Main", paths: null });
  // For Git these files stay as they are, so it says nothing of them, and has them as in the last commit when it stops.
  for (const [path, work] of [
    ["gone.txt", () => repository.merge("refs/heads/side")],
    ["a.bin", () => repository.merge("refs/heads/side", true)],
    ["gone.txt", () => repository.cherryPick(side)],
    ["a.bin", () => repository.revert(first)],
  ] as const) {
    put(path, "\0mine\n");
    await expect(work()).rejects.toThrow("Commit or stash what you changed in 1 file first");
    expect(read(path)).toBe("\0mine\n");
    await run("checkout", "--quiet", "--", path);
  }
});

test("one that cannot be written to its end leaves everything as it was", async () => {
  await firstCommit();
  await run("config", "merge.autostash", "true");
  await run("switch", "--quiet", "--create=side");
  put("a.txt", "side\n");
  put("gone.txt", "side\n");
  put("new.txt", "new\n");
  await run("add", "--all");
  await run("commit", "--quiet", "--message=Side");
  const side = await run("rev-parse", "HEAD");
  await run("switch", "--quiet", "main");
  for (const [name, does] of Object.entries({ clean: "cat", smudge: "false", required: "true" }))
    await run("config", `filter.broken.${name}`, does);
  await run("config", "core.attributesFile", join(home, "attributes"));
  writeFileSync(join(home, "attributes"), "new.txt filter=broken\n");
  put("src/b.txt", "mine\n");
  const repository = await open();
  for (const work of [() => repository.merge("refs/heads/side"), () => repository.cherryPick(side)]) {
    await expect(work()).rejects.toThrow("Nothing was changed");
    expect(await run("status", "--porcelain")).toBe("M src/b.txt");
  }
  // An agent writes a file that Git has just deleted.
  writeFileSync(join(home, "attributes"), "");
  await run("switch", "--quiet", "side");
  await run("rm", "--quiet", "gone.txt");
  await run("commit", "--quiet", "--message=Without it");
  await run("switch", "--quiet", "main");
  await run("config", "filter.broken.smudge", "echo new > gone.txt; false");
  writeFileSync(join(home, "attributes"), "new.txt filter=broken\n");
  await expect(repository.merge("refs/heads/side")).rejects.toThrow("smudge filter broken failed");
  expect(read("gone.txt")).toBe("new\n");
  await run("checkout", "--quiet", "--", "gone.txt");
  // Git has brought all of it, and staged it, when this says no.
  writeFileSync(join(home, "attributes"), "");
  put("a.txt", "main\n");
  await run("commit", "--quiet", "--message=Main", "a.txt");
  writeFileSync(join(top, ".git/hooks/prepare-commit-msg"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  await expect(repository.revert(await run("rev-parse", "HEAD"))).rejects.toThrow("Nothing was changed");
  expect(await run("status", "--porcelain")).toBe("M src/b.txt");
});

test("a commit brought here is taken back also where Git keeps its branches in the newer way", async () => {
  // Before 2.45 it has none.
  if (await run("init", "--quiet", "--ref-format=reftable", "newer").catch(() => "none")) return;
  const work = top;
  try {
    setTop(join(work, "newer"));
    put("a.txt", "a\n");
    await run("add", "--all");
    await run("commit", "--quiet", "--message=first");
    await run("switch", "--quiet", "--create=side");
    put("a.txt", "side\n");
    await run("commit", "--quiet", "--all", "--message=Side");
    const side = await run("rev-parse", "HEAD");
    await run("switch", "--quiet", "main");
    put("a.txt", "main\n");
    await run("commit", "--quiet", "--all", "--message=Main");
    const repository = await open();
    await expect(repository.cherryPick(side)).rejects.toThrow("Conflicts in 1 file. Nothing was changed");
    expect(await run("status", "--porcelain")).toBe("");
    await repository.cherryPick(side, true);
    expect((await repository.status()).underWay).toMatchObject({ what: "cherry-pick" });
    await repository.goOn("abort");
    expect(read("a.txt")).toBe("main\n");
  } finally {
    setTop(work);
  }
});

test("nothing that is brought here goes over a file that Git ignores", async () => {
  await firstCommit();
  const repository = await open();
  await repository.switchTo("side", true);
  put(".env", "theirs\n");
  put("a.txt", "side\n");
  await repository.commit({ message: "Side", paths: null });
  await repository.switchTo("main", false);
  put(".gitignore", ".env\n");
  put("a.txt", "main\n");
  await repository.commit({ message: "Main", paths: null });
  put(".env", "mine\n");
  const side = await run("rev-parse", "side");
  await expect(repository.merge("refs/heads/side")).rejects.toThrow("1 file here would be overwritten");
  await expect(repository.cherryPick(side)).rejects.toThrow("1 file here would be overwritten");
  await expect(repository.switchTo("side", false)).rejects.toThrow("would be overwritten");
  expect(read(".env")).toBe("mine\n");
});

test("what an agent has begun with several commits is not taken back", async () => {
  const repository = await twoSides();
  await run("cherry-pick", "side", "side~1").catch(() => {});
  put("a.txt", "resolved\n");
  await run("commit", "--quiet", "--all", "--message=Resolved");
  await expect(repository.revert(await run("rev-parse", "HEAD~1"))).rejects.toThrow("not finished");
  expect(await run("log", "-1", "--format=%s")).toBe("Resolved");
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
  await expect(repository.commit({ message: "Part", paths: ["a.txt"] })).rejects.toThrow("ends a merge");
  await repository.commit({ message: "Merge", paths: ["a.txt", "c.txt"] });
  expect(await run("log", "-1", "--format=%s %P")).toBe(
    `Merge ${await run("rev-parse", "HEAD~1", "side")}`.replace("\n", " "),
  );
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

test("commits that are on no branch are only left by who is sure", async () => {
  await firstCommit();
  const repository = await open();
  await run("switch", "--quiet", "--detach");
  await repository.switchTo("main", false);
  await run("switch", "--quiet", "--detach");
  put("a.txt", "an hour of work\n");
  await repository.commit({ message: "Work", paths: null });
  const work = await run("rev-parse", "HEAD");
  await expect(repository.switchTo("main", false)).rejects.toThrow("This would leave 1 commit on no branch");
  await expect(repository.switchTo("other", true, "refs/heads/main")).rejects.toThrow("would leave 1 commit");
  expect(await run("rev-parse", "HEAD")).toBe(work);
  await repository.switchTo("main", false, undefined, true);
  await run("switch", "--quiet", "--detach", work);
  // They come along to a new one from here, and are on that then.
  await repository.switchTo("kept", true);
  await repository.switchTo("main", false);
  expect(await run("rev-parse", "kept")).toBe(work);
});

test("a branch is only deleted when its commits are somewhere else", async () => {
  const repository = await twoSides();
  await repository.switchTo("same", true);
  await repository.switchTo("main", false);
  await repository.deleteBranch("same");
  await expect(repository.deleteBranch("side")).rejects.toThrow("not fully merged");
  expect((await repository.status()).branches.toSorted()).toEqual(["main", "side"]);
});

test("a branch gets another name, and is pushed by that", async () => {
  await firstCommit();
  await withRemote();
  const repository = await open();
  await repository.push();
  await repository.renameBranch("main", "Trunk");
  // On most disks of a Mac both are one file.
  await repository.renameBranch("Trunk", "trunk");
  expect(await repository.status()).toMatchObject({ branch: "trunk", branches: ["trunk"], upstream: null });
  await repository.push();
  expect(await repository.status()).toMatchObject({
    upstream: "origin/trunk",
    remoteBranches: ["main", "trunk"].map((name) => `origin/${name}`),
  });
  await repository.switchTo("other", true);
  await expect(repository.renameBranch("other", "trunk")).rejects.toThrow("already exists");
  expect((await repository.status()).branches.toSorted()).toEqual(["other", "trunk"]);
});

test("a commit gets a tag, which is pushed and deleted by itself", async () => {
  await firstCommit();
  await withRemote();
  await run("config", "tag.gpgSign", "true");
  const repository = await open();
  const commit = await run("rev-parse", "HEAD");
  const before = (await repository.status()).refs;
  await repository.tag("v1", commit);
  expect((await repository.status()).refs).not.toBe(before);
  expect((await repository.log({ ref: null }, 0, 1)).commits[0]!.refs).toContain("refs/tags/v1");
  await expect(repository.tag("v1", commit)).rejects.toThrow("already exists");
  await repository.pushTag("v1");
  await repository.deleteTag("v1");
  expect(await run("ls-remote", "origin")).toBe(`${commit}\trefs/tags/v1`);
  expect((await repository.log({ ref: null }, 0, 1)).commits[0]!.refs).not.toContain("refs/tags/v1");
});

test("another branch is compared from where both were the same", async () => {
  const repository = await twoSides();
  const compared = await repository.compare("refs/heads/side");
  expect(compared).toMatchObject({ ahead: 2, behind: 1 });
  expect(brief(compared.changes)).toEqual(["changed a.txt +1 -2", "new c.txt +1 -0"]);
  expect(await repository.text(`compare:${compared.base}..${compared.tip}`, "a.txt")).toEqual({
    oldText: "one\ntwo\n",
    newText: "side\n",
  });
  // One that has nothing in common with this.
  await run("switch", "--quiet", "--orphan", "alone");
  put("alone.txt", "x\n");
  await repository.commit({ message: "Alone", paths: null });
  expect(await repository.compare("refs/heads/main")).toMatchObject({ ahead: 2, behind: 1, changes: { total: 3 } });
  await expect(repository.compare("refs/heads/none")).rejects.toThrow("This branch is gone");
});

test("each line of a file says its commit, also under another name and further in", async () => {
  await firstCommit();
  const repository = await open();
  await run("mv", "a.txt", "b.txt");
  await repository.commit({ message: "Moved", paths: null });
  put("b.txt", "one\r\n  two\r\n\tthree\r\n");
  await repository.commit({ message: "Second\n\nauthor nobody", paths: null });
  put("b.txt", "zero\none\n  two\n\tthree\nlast");
  const blame = await repository.blame("b.txt");
  if (!("lines" in blame)) throw new Error("It has lines");
  expect(blame.lines).toEqual(["zero", "one", "  two", "\tthree", "last"]);
  const said = ({ commits, runs }: typeof blame) =>
    runs.map(({ commit, count }) => `${count} ${commit === null ? "now" : commits[commit]!.subject}`);
  expect(said(blame)).toEqual(["1 now", "2 first", "1 Second", "1 now"]);
  expect(blame.commits.every(({ author, at }) => author === "Veynode" && at > 0)).toBe(true);
  const committed = await repository.blame("b.txt", "refs/heads/main");
  expect("lines" in committed && said(committed)).toEqual(["2 first", "1 Second"]);
  put("b.txt", Buffer.from([1, 0, 2]));
  expect(await repository.blame("b.txt")).toEqual({ omitted: "binary" });
});
