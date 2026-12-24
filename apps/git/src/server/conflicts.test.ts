import { expect, test } from "bun:test";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import type { GitTake } from "../git";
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
  put("beside.txt", "Git would say that this could be committed\n");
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

/** `main` and `side` have both changed a file, and are merged with what is in conflict. */
async function merged(before: string, ours: string, theirs: string) {
  put("a.txt", before);
  await add("First");
  await run("switch", "--quiet", "--create=side");
  put("a.txt", theirs);
  await add("Theirs");
  await run("switch", "--quiet", "main");
  put("a.txt", ours);
  await add("Ours");
  const repository = await open();
  await repository.merge("refs/heads/side", true);
  return { repository, file: await repository.conflict("a.txt") };
}

test("where a line of the file looks like a mark, only all of it can be taken", async () => {
  const ours = "Install\n=======\nour way\n";
  const { repository, file } = await merged("text\n", ours, "their way\n");
  expect(file).toMatchObject({ names: null, there: { ours: true, theirs: true } });
  await repository.resolve("a.txt", file.version, "ours");
  expect(read("a.txt")).toBe(ours);
});

test("a file that Git is not to merge is not taken for one without a conflict", async () => {
  put(".gitattributes", "a.txt -merge\n");
  const { repository, file } = await merged("1\n", "ours\n", "theirs\n");
  expect(file).toMatchObject({ names: null, there: { ours: true, theirs: true } });
  await repository.resolve("a.txt", file.version, "theirs");
  expect(read("a.txt")).toBe("theirs\n");
});

test("one side everywhere is that also in the ends of its lines", async () => {
  const { repository, file } = await merged("1\n2\n", "1\nours\n", "1\r\ntheirs\r\n");
  await repository.resolve("a.txt", file.version, "theirPlaces");
  expect(read("a.txt")).toBe("1\r\ntheirs\r\n");
});

test("a conflict in one of the versions is the next one to resolve", async () => {
  const { repository, file } = await merged("1\n", "ours\n", "theirs\n");
  put("a.txt", "<<<<<<< HEAD\n<<<<<<<< a\none\n========\ntwo\n>>>>>>>> b\n=======\ntheirs\n>>>>>>> side\n");
  await expect(repository.resolve("a.txt", file.version, "ourPlaces")).rejects.toThrow("changed meanwhile");
  await repository.resolve("a.txt", (await repository.conflict("a.txt")).version, "ourPlaces");
  const next = await repository.conflict("a.txt");
  expect(next).toMatchObject({ ours: "one\n", theirs: "two\n", names: ["a", "b"] });
  await repository.resolve("a.txt", next.version, "theirPlaces");
  expect([read("a.txt"), (await repository.status()).conflicts]).toEqual(["two\n", 0]);
});

test("what somebody else has changed while a rebase waits is only lost to who is sure", async () => {
  const { repository } = await apart();
  put("other.txt", "1\n");
  await add("Another file");
  await run("switch", "--quiet", "side");
  await repository.rebaseByHand("main");
  put("other.txt", "an agent's\n");
  await expect(repository.goOn("abort")).rejects.toThrow("This would also take back other.txt");
  for (const path of ["a.txt", "gone.txt"])
    await repository.resolve(path, (await repository.conflict(path)).version, "theirs");
  await expect(repository.goOn("continue")).rejects.toThrow("nothing else is changed here, such as other.txt");
  await repository.goOn("abort", true);
  expect(await repository.status()).toMatchObject({ branch: "side", underWay: null, uncommitted: { total: 0 } });
});

test("a merge can still be taken back when a file has changed since it was resolved", async () => {
  const { repository, ours } = await apart();
  await repository.merge("refs/heads/side", true);
  await repository.resolve("a.txt", (await repository.conflict("a.txt")).version, "theirs");
  put("a.txt", "an agent's\n");
  await expect(repository.goOn("abort")).rejects.toThrow("This would also take back a.txt");
  expect(read("a.txt")).toBe("an agent's\n");
  await repository.goOn("abort", true);
  expect([await run("rev-parse", "HEAD"), read("a.txt")]).toEqual([ours, numbered("our first", "our last")]);
  expect(await repository.status()).toMatchObject({ underWay: null, uncommitted: { total: 0 } });
});

test("a file that has changed since it was resolved goes in as it is now", async () => {
  const { repository, side, ours } = await apart();
  const resolve = async (a: GitTake) => {
    for (const [path, take] of [["a.txt", a] as const, ["gone.txt", "ours"] as const])
      await repository.resolve(path, (await repository.conflict(path)).version, take);
    put("a.txt", "put together by an agent\n");
  };
  const begins = [
    { on: "main", at: ours, begin: () => repository.merge("refs/heads/side", true) },
    { on: "main", at: ours, begin: () => repository.cherryPick(side, true) },
    { on: "side", at: side, begin: () => repository.rebaseByHand("main") },
  ];
  // With ours the file is as in the last commit, so Git lists nothing staged of it.
  for (const take of ["theirPlaces", "ours"] as const)
    for (const { on, at, begin } of begins) {
      await run("switch", "--quiet", on);
      await begin();
      await resolve(take);
      await repository.goOn("continue");
      expect(await run("show", "HEAD:a.txt")).toBe("put together by an agent");
      expect(await repository.status()).toMatchObject({ underWay: null, uncommitted: { total: 0 } });
      await run("reset", "--quiet", "--hard", at);
    }
});

test("a conflict is not ended by discarding the file: that would take a side without saying so", async () => {
  const { repository } = await apart();
  await run("switch", "--quiet", "side");
  await repository.rebaseByHand("main");
  await expect(repository.discard("a.txt")).rejects.toThrow("a.txt is in conflict");
  expect((await repository.status()).conflicts).toBe(2);
});

test("what an agent stages or commits while a merge or a rebase waits is only lost to who is sure", async () => {
  put(".env", "example\n");
  put("other.txt", "1\n");
  const { repository } = await apart();
  await run("switch", "--quiet", "side");
  await run("rm", "--quiet", ".env");
  put(".gitignore", ".env\n");
  put("other.txt", "2\n");
  await add("Without .env");
  await run("switch", "--quiet", "main");
  await repository.merge("refs/heads/side", true);
  // It came from there as it is: nothing of anybody is lost.
  await repository.goOn("abort");
  await repository.merge("refs/heads/side", true);
  put("other.txt", "2, and an agent's\n");
  await run("add", "other.txt");
  await expect(repository.goOn("abort")).rejects.toThrow("This would also take back other.txt");
  put("other.txt", "2\n");
  await run("add", "other.txt");
  put(".env", "a secret\n");
  await expect(repository.goOn("abort")).rejects.toThrow("This would also take back .env");
  rmSync(join(top, ".env"));
  await repository.goOn("abort");

  await run("switch", "--quiet", "side");
  await repository.rebaseByHand("main");
  put("a.txt", "both\n");
  put("gone.txt", "both\n");
  await add("An agent's");
  await expect(repository.goOn("abort")).rejects.toThrow("This would also take back “An agent's”");
  await repository.goOn("abort", true);
  expect(await run("log", "-1", "--format=%s")).toBe("Without .env");
});

test("what an agent has done since the first of several stops is only lost to who is sure", async () => {
  put(".env", "example\n");
  const texts = (...lines: string[]) => lines.forEach((line, i) => put(`${i}.txt`, `${line}\n`));
  texts("one", "one", "one");
  await add("first");
  await run("switch", "--quiet", "--create=side");
  await run("rm", "--quiet", "--cached", ".env");
  put(".gitignore", ".env\n");
  await add("Without .env");
  for (const lines of [["side"], ["side", "one", "side"], ["side", "side", "side"]]) {
    texts(...lines);
    await add(`Side ${lines.length}`);
  }
  await run("switch", "--quiet", "--force", "main");
  texts("main", "main");
  await add("Main");
  await run("switch", "--quiet", "side");
  const repository = await open();
  await repository.rebaseByHand("main");
  put("0.txt", "both\n");
  await run("add", "0.txt");
  put("work.txt", "an hour\n");
  await add("An agent's");
  await repository.goOn("continue");
  expect((await repository.status()).uncommitted.files.map(({ path }) => path)).toEqual(["1.txt"]);
  await expect(repository.goOn("abort")).rejects.toThrow("This would also take back “An agent's”");
  await repository.goOn("abort", true);

  // The first of these takes .env out of Git, and the second stops.
  await run("switch", "--quiet", "main");
  await run("cherry-pick", "main..side").catch(() => undefined);
  put(".env", "a secret\n");
  await expect(repository.goOn("abort")).rejects.toThrow("This would also take back .env");
  expect(read(".env")).toBe("a secret\n");
});

test("a rebase does not begin where one of its commits would go over a file that Git ignores", async () => {
  const { repository } = await apart();
  await run("switch", "--quiet", "side");
  put(".env", "example\n");
  await add("By mistake");
  await run("rm", "--quiet", ".env");
  put(".gitignore", ".env\n");
  await add("Taken out");
  put(".env", "a secret\n");
  await expect(repository.rebaseByHand("main")).rejects.toThrow("1 file here would be overwritten");
  expect([read(".env"), (await repository.status()).underWay]).toEqual(["a secret\n", null]);
});

test("a file that only one side has stays as somebody has gone on with it", async () => {
  const { repository } = await apart();
  await repository.merge("refs/heads/side", true);
  put("gone.txt", "y, resolved\n");
  await repository.resolve("gone.txt", (await repository.conflict("gone.txt")).version, "ours");
  expect([read("gone.txt"), await run("show", ":gone.txt")]).toEqual(["y, resolved\n", "y, resolved"]);
});

test("a file that has two new names has its conflicts in both", async () => {
  put("a.txt", numbered("1", "9"));
  await add("First");
  await run("switch", "--quiet", "--create=side");
  await run("mv", "a.txt", "theirs.txt");
  put("theirs.txt", numbered("their first", "9"));
  await add("Side");
  await run("switch", "--quiet", "main");
  await run("mv", "a.txt", "ours.txt");
  put("ours.txt", numbered("our first", "9"));
  await add("Ours");
  const repository = await open();
  await repository.merge("refs/heads/side", true);
  const conflict = await repository.conflict("ours.txt");
  expect(conflict).toMatchObject({ ours: numbered("our first", "9"), theirs: numbered("their first", "9") });
  await expect(repository.resolve("ours.txt", conflict.version, "ours")).rejects.toThrow("places in ours.txt");
  await repository.resolve("ours.txt", conflict.version, "theirPlaces");
  expect(await run("show", ":ours.txt")).toBe(numbered("their first", "9").trim());
});

test("a file that Git ignores is not lost where a merge puts one from another folder", async () => {
  mkdirSync(join(top, "old"));
  for (const name of "abc") put(`old/${name}`, `${name}\n`);
  put(".gitignore", "secret.env\n");
  await add("First");
  await run("switch", "--quiet", "--create=side");
  put("old/secret.env", "theirs\n");
  await run("add", "--force", "old/secret.env");
  await add("With a file more");
  await run("switch", "--quiet", "main");
  await run("mv", "old", "new");
  await add("Another folder");
  put("new/secret.env", "mine\n");
  await expect((await open()).merge("refs/heads/side", true)).rejects.toThrow("1 file here would be overwritten");
  expect(read("new/secret.env")).toBe("mine\n");
});

test("a file whose last line has no end has none after a conflict there either", async () => {
  put("a.txt", "one\n");
  await run("add", ".");
  await run("commit", "-qm", "Base");
  await run("switch", "-qc", "side");
  put("a.txt", "theirs\n");
  await run("commit", "-qam", "Theirs");
  await run("switch", "-q", "main");
  put("a.txt", "ours");
  await run("commit", "-qam", "Ours");
  const repository = await open();
  await repository.merge("refs/heads/side", true);
  const taken = async (take: GitTake) => {
    await run("checkout", "-q", "--merge", "--", "a.txt");
    await repository.resolve("a.txt", (await repository.conflict("a.txt")).version, take);
    return read("a.txt");
  };
  expect(await taken("ourPlaces")).toBe("ours");
  expect(await taken("theirPlaces")).toBe("theirs\n");
  // Both: theirs come after ours, and the last of them has its end.
  expect(await taken([{ old: [1, 1], new: [0, 1] }])).toBe("ours\ntheirs\n");
});
