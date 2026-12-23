import { afterEach, beforeEach, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Changes, GitCommitDetail, GitLog, GitText } from "../git";
import { Folders } from "./folders";
import { gitServer } from "./tools";

let folder: string;
let folders: Folders;
let client: Client;

const git = (...args: string[]) => Bun.spawnSync(["git", "-C", folder, ...args]);
const makeRepository = () => {
  git("init", "--quiet", "--initial-branch=main");
  for (const [name, value] of Object.entries({
    "user.name": "Veynode",
    "user.email": "veynode@example.com",
    "commit.gpgsign": "false",
  }))
    git("config", name, value);
};

/** Calls a tool as the page does. */
async function call<Result = Changes>(name: string, args: Record<string, unknown> = {}): Promise<Result> {
  const result = await client.callTool({ name, arguments: { folder, ...args } });
  if (result.isError) throw new Error(JSON.stringify(result.content));
  return result.structuredContent as Result;
}

beforeEach(async () => {
  folder = realpathSync(mkdtempSync(join(tmpdir(), "git-app-")));
  folders = new Folders(3000, 200);
  const [here, there] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "0" });
  await gitServer(folders, async () => "<p>Git</p>").connect(there);
  await client.connect(here);
});
afterEach(async () => {
  await client.close();
  folders.close();
  rmSync(folder, { recursive: true, force: true });
});

test("a question for news is answered when there is some, also when the folder becomes a repository", async () => {
  const none = await call("changes");
  expect(none.status).toBeNull();
  const made = call("changes", { known: none.state });
  makeRepository();
  const { state, status } = await made;
  expect(status).toMatchObject({ branch: "main", uncommitted: { total: 0 } });

  const news = call("changes", { known: state });
  writeFileSync(join(folder, "Cargo.lock"), "a\n");
  const now = await news;
  expect(now.status!.uncommitted.files).toMatchObject([{ path: "Cargo.lock", kind: "new" }]);
  // Who has an older state does not wait.
  expect((await call("changes", { known: state })).state).toBe(now.state);
});

test("a repository that went, or another one further down, is noticed by those who wait", async () => {
  folders.close();
  folders = new Folders(300, 100);
  const next = async (known: string) => {
    for (;;) {
      const now = await folders.changes({ folder }, known);
      if (now.state !== known) return now;
    }
  };
  makeRepository();
  const outer = folder;
  folder = join(outer, "sub");
  mkdirSync(folder);
  const first = await folders.changes({ folder });
  expect(first.status!.branch).toBe("main");
  git("init", "--quiet", "--initial-branch=nested");
  const nested = await next(first.state);
  expect(nested.status!.branch).toBe("nested");
  rmSync(outer, { recursive: true });
  expect((await next(nested.state)).status).toBeNull();
  await expect(folders.changes({ folder })).rejects.toThrow("not there any more");
});

test("a tool that changes something answers how the repository is after it, and those who wait hear of it", async () => {
  makeRepository();
  writeFileSync(join(folder, "a.txt"), "a\n");
  const { state } = await call("changes");
  expect(await call<unknown>("text", { scope: "uncommitted", path: "a.txt" })).toEqual({
    oldText: null,
    newText: "a\n",
  });
  const news = call("changes", { known: state });
  const done = await call("commit", { message: "First", paths: ["a.txt"] });
  expect(done.status!.uncommitted.total).toBe(0);
  expect((await news).state).toBe(done.state);
});

test("what is refused says why, and no path leads out of the repository", async () => {
  await expect(call("push")).rejects.toThrow("not in a Git repository");
  makeRepository();
  await expect(call("push")).rejects.toThrow("nowhere to push");
  for (const path of ["../a", "/etc/hosts", "a/../../b"]) await expect(call("discard", { path })).rejects.toThrow();
  await expect(call("switch", { branch: "--orphan", create: false })).rejects.toThrow();
  for (const ref of ["--output=/tmp/x", "main", "refs/heads/a b"])
    await expect(call("log", { ref, skip: 0, most: 1 })).rejects.toThrow();
  await expect(call("text", { scope: "commit:HEAD", path: "a" })).rejects.toThrow();
  await expect(call("show", { commit: "HEAD" })).rejects.toThrow();
});

test("a commit of the history can be opened, and a file in it", async () => {
  makeRepository();
  writeFileSync(join(folder, "a.txt"), "a\n");
  await call("commit", { message: "First", paths: null });
  const { commits } = await call<GitLog>("log", { ref: "HEAD", skip: 0, most: 10 });
  const commit = commits[0]!.hash;
  const { changes } = await call<GitCommitDetail>("show", { commit });
  expect(changes.files).toMatchObject([{ path: "a.txt", kind: "new" }]);
  expect(await call<GitText>("text", { scope: `commit:${commit}`, path: "a.txt" })).toEqual({
    oldText: null,
    newText: "a\n",
  });
});

test("some of a file's changes are committed, and the others put aside", async () => {
  makeRepository();
  writeFileSync(join(folder, "a.txt"), "1\n2\n3\n");
  await call("commit", { message: "First", paths: null });
  writeFileSync(join(folder, "a.txt"), "one\n2\nthree\n");
  const { version } = (await call("changes")).status!.uncommitted.files[0]!;
  const parts = [{ path: "a.txt", version, blocks: [{ old: [0, 1], new: [0, 1] }] }];
  await call("commit", { message: "Second", paths: [], parts });
  const { stashes } = (await call("stash", { message: "", paths: ["a.txt"] })).status!;
  const stash = stashes[0]!.hash;
  expect((await call<GitCommitDetail>("show", { commit: stash, stash: true })).changes).toMatchObject({ total: 1 });
  expect(await call<GitText>("text", { scope: `stash:${stash}`, path: "a.txt" })).toEqual({
    oldText: "one\n2\n3\n",
    newText: "one\n2\nthree\n",
  });
  expect((await call("drop_stash", { stash })).status!.stashes).toEqual([]);
});
