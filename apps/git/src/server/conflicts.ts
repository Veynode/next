import type { GitUnderWay } from "../git";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { startsOf } from "./blocks";

type Run = (args: string[]) => Promise<Buffer>;

/** What is in Git's folder while one of these commands waits for the person. */
export const HEADS = { merge: "MERGE_HEAD", "cherry-pick": "CHERRY_PICK_HEAD", revert: "REVERT_HEAD" };
export const REBASING = ["rebase-merge", "rebase-apply"];
/** Of several commits to bring here or take back, some are still to come. */
export const SEQUENCE = "sequencer";

/**
 * The two versions of a file that Git could not merge, from its marks: each is all of the file, with its own lines where
 * they differ. `names`: what Git calls them. Null when there is no mark in it, or not all that belong together.
 */
export function versionsOf(file: Buffer): { ours: Buffer; theirs: Buffer; names: [string, string] | null } {
  const starts = startsOf(file);
  const [ours, theirs]: [Buffer[], Buffer[]] = [[], []];
  let names: [string, string] | null = null;
  /** The marks are as long as the first of them. Undefined between two conflicts. */
  let within: { length: number; part: "ours" | "base" | "theirs" } | undefined;
  for (const [i, start] of starts.slice(0, -1).entries()) {
    const line = file.subarray(start, starts[i + 1]);
    const [, mark = "", name = ""] = /^(<{7,}|\|{7,}|={7,}|>{7,})(?: ([^\r\n]*))?\r?\n?$/.exec(line.toString()) ?? [];
    const isNext = (sign: string) => within?.length === mark.length && mark.startsWith(sign);
    if (!within && mark.startsWith("<")) {
      within = { length: mark.length, part: "ours" };
      names ??= [name, ""];
    } else if (within?.part === "ours" && isNext("|")) within.part = "base";
    else if (within && within.part !== "theirs" && isNext("=")) within.part = "theirs";
    else if (within?.part === "theirs" && isNext(">")) {
      within = undefined;
      names![1] ||= name;
    } else {
      if (within?.part !== "theirs" && within?.part !== "base") ours.push(line);
      if (!within || within.part === "theirs") theirs.push(line);
    }
  }
  if (within || !names) return { ours: file, theirs: file, names: null };
  return { ours: Buffer.concat(ours), theirs: Buffer.concat(theirs), names };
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
  const [merged, picked, reverted] = await Promise.all(Object.values(HEADS).map(read));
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
