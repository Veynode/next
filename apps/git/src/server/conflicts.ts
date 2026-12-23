import type { GitUnderWay } from "../git";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { startsOf } from "./blocks";

type Run = (args: string[]) => Promise<Buffer>;

/** What is in Git's folder while one of these commands waits for the person. */
export const HEADS = { merge: "MERGE_HEAD", "cherry-pick": "CHERRY_PICK_HEAD", revert: "REVERT_HEAD" };
export const REBASING = ["rebase-merge", "rebase-apply"];
/** Of several commits to bring here or take back, some are still to come. */
export const SEQUENCE = "sequencer";

/** How many signs a mark of Git's has, if a file's attributes do not say another number. */
export const MARK_SIZE = 7;

type Versions = {
  ours: Buffer;
  theirs: Buffer;
  /** What Git calls them. Null when there is no mark in it, or not all that belong together. */
  names: [ours: string, theirs: string] | null;
  /** How long the marks are. Others may be in them, where files with conflicts of their own were merged. */
  lengths: Set<number>;
  /** One of the marks may as well be a line of the file: a heading can be underlined like that. */
  unsure: boolean;
  /** There is a conflict at the end. Git ends the last line of each version there, also where the file does not. */
  atEnd: boolean;
};

/**
 * The two versions of a file that Git could not merge, from its marks: each is all of the file, with its own lines where
 * they differ. `size`: how long a mark is at least.
 */
export function versionsOf(file: Buffer, size = MARK_SIZE): Versions {
  const isMark = new RegExp(`^(<{${size},}|\\|{${size},}|={${size},}|>{${size},})(?: ([^\\r\\n]*))?\\r?\\n?$`);
  const lengths = new Set<number>();
  let unsure = false;
  const starts = startsOf(file);
  const [ours, theirs]: [Buffer[], Buffer[]] = [[], []];
  let names: [string, string] | null = null;
  /** The marks are as long as the first of them. Undefined between two conflicts. */
  let within: { length: number; part: "ours" | "base" | "theirs" } | undefined;
  let atEnd = false;
  for (const [i, start] of starts.slice(0, -1).entries()) {
    const line = file.subarray(start, starts[i + 1]);
    const [, mark = "", name = ""] = isMark.exec(line.toString()) ?? [];
    atEnd = false;
    const isNext = (sign: string) => within?.length === mark.length && mark.startsWith(sign);
    if (!within && mark.startsWith("<")) {
      within = { length: mark.length, part: "ours" };
      lengths.add(mark.length);
      names ??= [name, ""];
    } else if (within?.part === "ours" && isNext("|")) within.part = "base";
    else if (within && within.part !== "theirs" && isNext("=")) within.part = "theirs";
    else if (within?.part === "theirs" && isNext(">")) {
      within = undefined;
      atEnd = true;
      names![1] ||= name;
    } else {
      if (within?.part === "theirs" && isNext("=")) unsure = true;
      if (within?.part !== "theirs" && within?.part !== "base") ours.push(line);
      if (!within || within.part === "theirs") theirs.push(line);
    }
  }
  if (within || !names) return { ours: file, theirs: file, names: null, lengths, unsure, atEnd };
  return { ours: Buffer.concat(ours), theirs: Buffer.concat(theirs), names, lengths, unsure, atEnd };
}

/** With its end, if it has one. */
const lastLine = (text: Buffer) => text.subarray(text.subarray(0, -1).lastIndexOf(10) + 1);

/**
 * What was chosen in a file with a conflict at its end, without the end of the last line that is only there because of
 * Git's mark. `sides`: a version, as it is between the marks, and how Git has it.
 */
export function asItEnded(chosen: Buffer, sides: { version: Buffer; blob: Buffer }[]): Buffer {
  const last = lastLine(chosen);
  const words = last.subarray(0, last.at(-1) !== 10 ? last.length : last.at(-2) === 13 ? -2 : -1);
  const from = sides.filter(({ version }) => lastLine(version).equals(last));
  if (from.length === 0 || from.some(({ blob }) => !lastLine(blob).equals(words))) return chosen;
  return chosen.subarray(0, chosen.length - last.length + words.length);
}

/** A version has lines of its own that look like the marks around a conflict, as in a text about them. */
export const hasMarks = (version: Buffer, lengths: Set<number>): boolean =>
  [...version.toString("latin1").matchAll(/^(<+|\|+|>+)(?= |\r?$)/gm)].some(([, mark = ""]) =>
    lengths.has(mark.length),
  );

/** The commit that a rebase began at, or the first of several that are brought here. */
export async function readStart(folder: string): Promise<string | undefined> {
  const names = [...REBASING.map((where) => join(where, "orig-head")), join(SEQUENCE, "head")];
  const said = await Promise.all(names.map((name) => readFile(join(folder, name), "utf8").catch(() => "")));
  return said.map((one) => one.trim()).find(Boolean);
}

/** The next step of a rebase that was begun in a terminal has the person write a message. */
export async function asksForMessage(folder: string): Promise<boolean> {
  const read = async (name: string) =>
    (await readFile(join(folder, REBASING[0]!, name), "utf8").catch(() => "")).trim().split("\n");
  const [done, todo] = await Promise.all([read("done"), read("git-rebase-todo")]);
  return [...done.slice(-1), ...todo].some((line) => /^r(eword)? /.test(line));
}

/** The commit that one of `HEADS` names, or nothing. With its newer way to keep branches, Git keeps two of them there. */
export async function readHead(run: Run, folder: string, name: string): Promise<string> {
  const said = (await readFile(join(folder, name), "utf8").catch(() => "")).trim();
  if (said || !existsSync(join(folder, "reftable"))) return said;
  return run(["rev-parse", "--verify", "--quiet", name]).then(
    (named) => named.toString().trim(),
    () => "",
  );
}

/** What waits for the person in Git's folder, and what the two sides of its conflicts are. */
export async function readUnderWay(run: Run, folder: string, branch: string | null): Promise<GitUnderWay | null> {
  const read = async (name: string) => (await readFile(join(folder, name), "utf8").catch(() => "")).trim();
  const shortOf = (hash: string) => hash.slice(0, 8);
  const here = branch ?? "HEAD";
  for (const where of REBASING) {
    const onto = await read(`${where}/onto`);
    if (!onto) continue;
    const names = await run(["for-each-ref", "--count=1", `--points-at=${onto}`, "--format=%(refname:short)"]);
    const from = (await read(`${where}/head-name`)).replace(/^refs\/heads\//, "");
    return { what: "rebase", ours: names.toString().trim() || shortOf(onto), theirs: from || "HEAD" };
  }
  const [merged, picked, reverted] = await Promise.all(Object.values(HEADS).map((name) => readHead(run, folder, name)));
  if (merged) {
    const [, name] = /^Merge [a-z- ]+ '([^']+)'/.exec(await read("MERGE_MSG")) ?? [];
    return { what: "merge", ours: here, theirs: name ?? shortOf(merged) };
  }
  if (picked) return { what: "cherry-pick", ours: here, theirs: shortOf(picked) };
  if (reverted) return { what: "revert", ours: here, theirs: `before ${shortOf(reverted)}` };
  // The person has made a commit of the last one, and there are more to come.
  const [, next, hash = ""] = /^(pick|revert) ([\da-f]+)/.exec(await read(`${SEQUENCE}/todo`)) ?? [];
  if (next) return { what: next === "pick" ? "cherry-pick" : "revert", ours: here, theirs: shortOf(hash) };
  return null;
}
