import { expect, test } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";

import { versionsOf } from "./conflicts";
import { brief, eachInItsOwn, open, put, read, run, top } from "./for-tests";

eachInItsOwn();

const versions = (file: string) => {
  const { ours, theirs, names } = versionsOf(Buffer.from(file));
  return { ours: ours.toString(), theirs: theirs.toString(), names };
};

test("the two versions of a file are read from its marks", () => {
  const file = [
    "a",
    "<<<<<<< HEAD",
    "ours",
    "||||||| 1234567",
    "before",
    "=======",
    "theirs",
    ">>>>>>> side",
    "b",
    "<<<<<<< HEAD",
    "=======",
    "added\r",
    ">>>>>>> side",
    // A heading underlined, and no conflict.
    "=======",
    "end",
  ];
  expect(versions(file.join("\n"))).toEqual({
    ours: "a\nours\nb\n=======\nend",
    theirs: "a\ntheirs\nb\nadded\r\n=======\nend",
    names: ["HEAD", "side"],
  });
  // Somebody has taken one of the marks out by hand.
  const half = "a\n<<<<<<< HEAD\nours\n=======\ntheirs\n";
  expect(versions(half)).toEqual({ ours: half, theirs: half, names: null });
});

const numbered = (first: string, last: string) => [first, ..."2345678", last, ""].join("\n");
const add = async (message: string) => {
  await run("add", "--all");
  await run("commit", "--quiet", `--message=${message}`);
  return run("rev-parse", "HEAD");
};

/** `side` and `main` have both changed the ends of a file; one has taken another file away, which the other changed. */
async function apart() {
  put("a.txt", numbered("1", "9"));
  put("gone.txt", "x\n");
  await add("First");
  await run("switch", "--quiet", "--create=side");
  put("a.txt", numbered("their first", "their last"));
  rmSync(join(top, "gone.txt"));
  const side = await add("Side");
  await run("switch", "--quiet", "main");
  put("a.txt", numbered("our first", "our last"));
  put("gone.txt", "y\n");
  const ours = await add("Ours");
  return { repository: await open(), side, ours };
}

test("a merge stays with its conflicts when it is asked to, and is finished with what was chosen", async () => {
  const { repository, side, ours } = await apart();
  await expect(repository.merge("refs/heads/side")).rejects.toThrow("Conflicts in 2 files. Nothing was changed");
  await repository.merge("refs/heads/side", true);
  const { underWay, conflicts } = await repository.status();
  expect({ underWay, conflicts }).toEqual({ underWay: { what: "merge", ours: "main", theirs: "side" }, conflicts: 2 });
  await expect(repository.goOn("continue")).rejects.toThrow("conflicts to resolve");

  const file = await repository.conflict("a.txt");
  expect(file).toMatchObject({
    ours: numbered("our first", "our last"),
    theirs: numbered("their first", "their last"),
    names: ["HEAD", "refs/heads/side"],
  });
  // The last line of theirs, and the first of ours.
  const last = { old: [8, 9], new: [8, 9] } as const;
  await expect(repository.resolve("a.txt", "another", "ours")).rejects.toThrow("changed meanwhile");
  await repository.resolve("a.txt", file.version, [{ old: [...last.old], new: [...last.new] }]);
  expect(read("a.txt")).toBe(numbered("our first", "their last"));

  const gone = await repository.conflict("gone.txt");
  expect(gone).toMatchObject({ there: { ours: true, theirs: false } });
  await repository.resolve("gone.txt", gone.version, "theirs");
  expect(existsSync(join(top, "gone.txt"))).toBe(false);

  await repository.goOn("continue");
  expect(await run("log", "-1", "--format=%s|%P")).toBe(`Merge branch 'side'|${ours} ${side}`);
  expect(await repository.status()).toMatchObject({ underWay: null, conflicts: 0, uncommitted: { total: 0 } });
});

test("a merge that waits is taken back, with what was not committed", async () => {
  const { repository, ours } = await apart();
  put("mine.txt", "mine\n");
  await repository.merge("refs/heads/side", true);
  await repository.goOn("abort");
  expect([await run("rev-parse", "HEAD"), read("a.txt"), read("mine.txt")]).toEqual([
    ours,
    numbered("our first", "our last"),
    "mine\n",
  ]);
  expect((await repository.status()).underWay).toBeNull();
});

test("a rebase goes from one conflict to the next, and leaves out what comes to nothing", async () => {
  const { repository, ours } = await apart();
  await run("switch", "--quiet", "side");
  put("a.txt", numbered("their other first", "their last"));
  await add("Side again");
  put("new.txt", "new\n");
  await add("New");

  await repository.rebaseByHand("main");
  expect(await repository.status()).toMatchObject({
    underWay: { what: "rebase", ours: "main", theirs: "side" },
    conflicts: 2,
  });
  // All of it as it is on main: there is no commit to make of the first.
  for (const path of ["a.txt", "gone.txt"])
    await repository.resolve(path, (await repository.conflict(path)).version, "ours");
  await repository.goOn("continue");

  const status = await repository.status();
  expect([status.conflicts, brief(status.uncommitted)[0]]).toEqual([1, expect.stringContaining("conflict a.txt")]);
  await repository.resolve("a.txt", (await repository.conflict("a.txt")).version, "theirs");
  await repository.goOn("continue");
  expect(await run("log", "--format=%s", `${ours}..side`)).toBe("New\nSide again");
  expect([read("a.txt"), read("gone.txt")]).toEqual([numbered("their other first", "their last"), "y\n"]);
  expect(await repository.status()).toMatchObject({ branch: "side", underWay: null });
});

test("a commit brought here that comes to nothing is left out", async () => {
  const { repository, side, ours } = await apart();
  await repository.cherryPick(side, true);
  expect((await repository.status()).underWay).toEqual({
    what: "cherry-pick",
    ours: "main",
    theirs: side.slice(0, 8),
  });
  for (const path of ["a.txt", "gone.txt"])
    await repository.resolve(path, (await repository.conflict(path)).version, "ours");
  await repository.goOn("continue");
  expect(await run("rev-parse", "HEAD")).toBe(ours);
  expect((await repository.status()).underWay).toBeNull();
});
