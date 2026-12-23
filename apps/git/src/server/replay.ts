import { CONFLICTS } from "../git";
import type { git, GitError } from "./command";

export type Run = (args: string[], options?: Parameters<typeof git>[2]) => Promise<Buffer>;

/**
 * A commit that is made again. `message`: another one than it had. `into`: together with the one before it. `isThere`:
 * the branch it goes on has the same change.
 */
export type Step = { hash: string; message?: string | undefined; into?: boolean; isThere?: boolean };

type Commit = { hash: string; parents: string[]; tree: string; by: Record<string, string>; message: string };

/** Whose a commit is that only Git sees. The person may not have said who they are. */
const NOBODY = Object.fromEntries(
  ["AUTHOR", "COMMITTER"].flatMap((who) => [
    [`GIT_${who}_NAME`, "Git"],
    [`GIT_${who}_EMAIL`, "git@localhost"],
  ]),
);

export const filesOf = (count: number) => `${count} ${count === 1 ? "file" : "files"}`;

/**
 * What comes out when the changes from `base` to the commit `theirs` are made to a folder that is as `tree`, by Git's
 * name for that. No file is touched. `at`: what to call the change when it does not fit. Without a base there was
 * nothing before.
 */
export async function mergedTree(run: Run, tree: string, base: string | undefined, theirs: string, at = "") {
  const [name, ...files] = await merge(run, await commitOf(run, tree, base), theirs);
  if (files.length > 0) throw new Error(`${CONFLICTS}${filesOf(files.length)}${at}. Nothing was changed`);
  return name!;
}

/**
 * The files here once the changes between two commits or trees are made to the last commit, with those that are in
 * conflict. Git may put one into another folder than it is in there.
 */
export async function treeAfter(run: Run, from: string, to: string): Promise<{ tree: string; conflicts: string[] }> {
  const base = await commitOf(run, `${from}^{tree}`);
  const [ours, theirs] = await Promise.all(["HEAD", to].map((one) => commitOf(run, `${one}^{tree}`, base)));
  const [tree, ...conflicts] = await merge(run, ours!, theirs!);
  return { tree: tree!, conflicts };
}

/** Git merges commits, so for it a folder is one. */
const commitOf = (run: Run, tree: string, parent?: string) =>
  line(run, ["commit-tree", tree, ...(parent ? ["-p", parent] : []), "-m", "now"], { env: NOBODY });

/** Git's name for what comes out, and then the files in conflict. */
async function merge(run: Run, ours: string, theirs: string): Promise<string[]> {
  const how = ["--write-tree", "--name-only", "--no-messages", "-z", "--allow-unrelated-histories"];
  try {
    return (await run(["merge-tree", ...how, ours, theirs])).toString().split("\0").filter(Boolean);
  } catch (error) {
    const { code, output } = error as GitError;
    if (code === 129) throw new Error("Git is too old for this. It takes 2.38 or a newer one");
    const said = output?.split("\0").filter(Boolean) ?? [];
    if (code !== 1 || said.length < 2) throw error;
    return said;
  }
}

/**
 * Makes commits again, one on the other, and says what the last is called. `onto`: where the first one stands; undefined
 * when it is to be the first of all. They are only made: no branch and no file is another one after that. A change that
 * is there already has no commit any more.
 */
export async function replay(run: Run, onto: string | undefined, steps: Step[]): Promise<string | undefined> {
  const names = steps.map(({ hash }) => hash);
  const parents = names.map((name) => `${name}^@`);
  const known = await readAll(run, [...(onto ? [onto] : []), ...names, ...parents]);
  const nothing = await line(run, ["hash-object", "-t", "tree", "/dev/null"]);
  const signs = await line(run, ["config", "--type=bool", "--get", "commit.gpgSign"]).catch(() => "");
  const make = async (tree: string, parents: string[], { by, message }: Pick<Commit, "by" | "message">) => {
    const how = [...parents.flatMap((parent) => ["-p", parent]), ...(signs === "true" ? ["-S"] : []), "-F", "-"];
    const args = ["-c", "i18n.commitEncoding=UTF-8", "commit-tree", tree, ...how];
    return { hash: await line(run, args, { env: by, input: `${message}\n` }), parents, tree, by, message };
  };

  let last = onto === undefined ? undefined : known.get(onto)!;
  for (const { hash, message, into, isThere } of steps) {
    const commit = known.get(hash)!;
    if (commit.parents.length > 1) throw new Error("There is a merge among these commits. Nothing was changed");
    const [parent] = commit.parents;
    if (parent === last?.hash && message === undefined && !into) {
      last = commit;
      continue;
    }
    const before = parent === undefined ? nothing : known.get(parent)!.tree;
    // One without a change is the same as any other of these, and stays.
    if (isThere && commit.tree !== before) continue;
    const now = last?.tree ?? nothing;
    const at = ` at “${commit.message.split("\n")[0]}”`;
    const tree = before === now ? commit.tree : await mergedTree(run, now, parent, hash, at);
    const said = { by: commit.by, message: message ?? commit.message };
    if (into && last) last = await make(tree, last.parents, { ...said, by: last.by });
    else if (tree !== now || commit.tree === before) last = await make(tree, last ? [last.hash] : [], said);
  }
  return last?.hash;
}

async function readAll(run: Run, names: string[]): Promise<Map<string, Commit>> {
  const fields = ["%H", "%P", "%T", "%an", "%ae", "%ad", "%B"];
  const how = ["-z", "--no-walk=unsorted", "--no-show-signature", "--encoding=UTF-8", "--date=raw", "--stdin"];
  const said = await run(["log", ...how, `--format=${fields.join("%x00")}`], { input: names.join("\n") });
  // Git takes the bytes of an old commit as they are, if that does not say what they are in.
  const parts = said
    .toString("latin1")
    .split("\0")
    .map((field) => textOf(Buffer.from(field, "latin1")));
  const commits = new Map<string, Commit>();
  for (let i = 0; i + fields.length <= parts.length; i += fields.length) {
    const [hash = "", parents = "", tree = "", name = "", email = "", at = "", message = ""] = parts.slice(i);
    const by = { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: `@${at}` };
    commits.set(hash, { hash, parents: parents.split(" ").filter(Boolean), tree, by, message: message.trimEnd() });
  }
  return commits;
}

/** UTF-8, or else what Git takes it for: Latin-1. */
function textOf(bytes: Buffer): string {
  const text = bytes.toString();
  return Buffer.from(text).equals(bytes) ? text : bytes.toString("latin1");
}

const line = async (...[run, ...given]: [Run, ...Parameters<Run>]) => (await run(...given)).toString().trim();
