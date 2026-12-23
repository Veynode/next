import type { GitCommit, GitLog, GitLogOf } from "../git";

type Run = (args: string[]) => Promise<Buffer>;

/** What is read of a commit, each ended by a zero byte: a message can have anything else in it. */
const FIELDS = ["%H", "%P", "%an", "%ct", "%D", "%s"];
/** Whatever the person's own settings say. */
const LOG = ["log", "-z", "--no-show-signature", "--encoding=UTF-8", "--decorate=full"];

/** The commits of a history, some at a time. */
export async function readLog(run: Run, of: GitLogOf, skip: number, most: number): Promise<GitLog> {
  const { ref, without, path, query } = of;
  const has = (name: string) => find(run, name);
  const from = ref === null ? ["--branches", "--remotes", ...((await has("HEAD")) ? ["HEAD"] : [])] : [ref];
  // A branch that is gone, or one without a commit.
  if (ref !== null && !(await has(ref))) return { commits: [], more: false };
  const log = async (first: number, count: number, ...only: string[]) =>
    readCommits(
      await run([
        ...LOG,
        `--format=${FIELDS.join("%x00")}`,
        `--skip=${first}`,
        `--max-count=${count}`,
        ...only,
        ...(path === undefined ? [] : ["--follow"]),
        ...from,
        ...(without === undefined ? [] : [`^${without}`]),
        "--",
        ...(path === undefined ? [] : [path]),
      ]),
    );
  // One more than asked for says whether there are more.
  // A rebase makes many in one second: by their time alone a parent could come before its child, and the graph would
  // have no line between them.
  if (!query) return cut(await log(skip, most + 1, ...(path === undefined ? ["--date-order"] : [])), most);

  // Git finds what has both, and here one of them is enough. So each is asked for from its start.
  const words = (where: string) =>
    log(0, skip + most + 1, "--regexp-ignore-case", "--fixed-strings", `--${where}=${query}`);
  const [named, said, by] = await Promise.all([
    /^[\da-f]{4,64}$/i.test(query) ? has(query).then((hash) => (hash ? readOne(run, hash) : undefined)) : undefined,
    words("grep"),
    words("author"),
  ]);
  const found = new Map([...said, ...by].toSorted((a, b) => b.at - a.at).map((commit) => [commit.hash, commit]));
  if (named) found.delete(named.hash);
  return cut([...(named ? [named] : []), ...found.values()].slice(skip), most);
}

/** A commit by any of its names. Undefined when there is none, or several begin like this. */
const find = async (run: Run, name: string): Promise<string | undefined> =>
  (await run(["rev-parse", "--verify", "--quiet", `${name}^{commit}`]).catch(() => undefined))?.toString().trim();

const readOne = async (run: Run, hash: string) =>
  readCommits(await run([...LOG, `--format=${FIELDS.join("%x00")}`, "--max-count=1", hash, "--"]))[0];

/** A commit with all of its message. */
export async function readCommit(run: Run, hash: string): Promise<GitCommit & { email: string; body: string }> {
  const [commit, said] = await Promise.all([
    readOne(run, hash),
    run([...LOG, "--format=%ae%x00%b", "--max-count=1", hash, "--"]),
  ]);
  if (!commit) throw new Error("This commit is not here");
  const [email = "", body = ""] = said.toString().split("\0");
  return { ...commit, email, body: body.trim() };
}

const cut = (commits: GitCommit[], most: number): GitLog => ({
  commits: commits.slice(0, most),
  more: commits.length > most,
});

function readCommits(said: Buffer): GitCommit[] {
  const parts = said.toString().split("\0");
  const commits: GitCommit[] = [];
  for (let i = 0; i + FIELDS.length <= parts.length; i += FIELDS.length) {
    const [hash = "", parents = "", author = "", at = "", refs = "", subject = ""] = parts.slice(i);
    commits.push({
      hash,
      parents: parents.split(" ").filter(Boolean),
      author,
      at: Number(at) * 1000,
      // `HEAD -> refs/heads/main, tag: refs/tags/v1`. No name has a space in it.
      refs: refs
        .split(", ")
        .map((name) => name.replace(/^(HEAD -> |tag: )/, ""))
        .filter((name) => name.startsWith("refs/") && !name.endsWith("/HEAD")),
      subject,
    });
  }
  return commits;
}
