import type { GitBlame, GitCommit, GitCommitDetail, GitLog, GitLogOf } from "../git";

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
  if (!query && path === undefined) return cut(await log(skip, most + 1, "--date-order"), most);
  const some = async (commits: GitCommit[]) => {
    const found = cut(commits.slice(skip), most);
    return ref === null ? { ...found, commits: await markOwn(run, found.commits) } : found;
  };
  // What Git skips of a file's are commits of any file.
  if (!query) return some(await log(0, skip + most + 1));

  // Git finds what has both, and here one of them is enough. So each is asked for from its start.
  const words = (where: string) =>
    log(0, skip + most + 1, "--regexp-ignore-case", "--fixed-strings", `--${where}=${query}`);
  const [named, said, by] = await Promise.all([
    /^[\da-f]{4,64}$/i.test(query) ? byName(run, query, ref, without) : undefined,
    words("grep"),
    words("author"),
  ]);
  const found = new Map([...said, ...by].toSorted((a, b) => b.at - a.at).map((commit) => [commit.hash, commit]));
  if (named) found.delete(named.hash);
  return some([...(named ? [named] : []), ...found.values()]);
}

/** Says of each whether the branch here has it. */
async function markOwn(run: Run, commits: GitCommit[]): Promise<GitCommit[]> {
  if (commits.length === 0) return commits;
  const said = await run(["rev-list", ...commits.map(({ hash }) => hash), "^HEAD"]).catch(() => undefined);
  // Without a commit here none is its own.
  if (!said) return commits;
  const others = new Set(said.toString().split("\n"));
  return commits.map((commit) => (others.has(commit.hash) ? commit : { ...commit, isOwn: true }));
}

/** A commit by any of its names. Undefined when there is none, or several begin like this. */
const find = async (run: Run, name: string): Promise<string | undefined> =>
  (await run(["rev-parse", "--verify", "--quiet", `${name}^{commit}`]).catch(() => undefined))?.toString().trim();

/** The commit whose name begins so, if it is in this history. A branch may be called like that too. */
async function byName(run: Run, begin: string, ref: string | null, without: string | undefined) {
  const hash = await find(run, begin);
  if (!hash?.startsWith(begin.toLowerCase())) return undefined;
  const isIn = (of: string) =>
    run(["merge-base", "--is-ancestor", hash, of]).then(
      () => true,
      () => false,
    );
  if ((ref !== null && !(await isIn(ref))) || (without !== undefined && (await isIn(without)))) return undefined;
  return readOne(run, hash);
}

const readOne = async (run: Run, hash: string) =>
  readCommits(await run([...LOG, `--format=${FIELDS.join("%x00")}`, "--max-count=1", hash, "--"]))[0];

/** A commit with all of its message. */
export async function readCommit(run: Run, hash: string): Promise<Omit<GitCommitDetail, "changes">> {
  const [commit, said] = await Promise.all([
    readOne(run, hash),
    run([...LOG, "--format=%ae%x00%b%x00%B", "--max-count=1", hash, "--"]),
  ]);
  if (!commit) throw new Error("This commit is not here");
  const [email = "", body = "", message = ""] = said.toString().split("\0");
  return { ...commit, email, body: body.trim(), message: message.trim() };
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

/** Which commit each line of a file is from. `ref`: undefined for the file as it is now. */
export async function readBlame(run: Run, path: string, ref: string | undefined): Promise<GitBlame> {
  // Who has only moved a line further in has not written it.
  const said = await run(["blame", "--porcelain", "-w", ...(ref === undefined ? [] : [ref]), "--", path]);
  const lines: string[] = [];
  const commits: { hash: string; author: string; at: number; subject: string }[] = [];
  const runs: { commit: number | null; count: number }[] = [];
  /** The place of each commit. What is not committed has a hash of zeros. */
  const places = new Map<string, number | null>();
  let commit: number | null = null;
  for (const line of said.toString().split("\n")) {
    if (line.startsWith("\t")) {
      lines.push(line.slice(1).replace(/\r$/, ""));
      const last = runs.at(-1);
      if (last?.commit === commit) last.count++;
      else runs.push({ commit, count: 1 });
      continue;
    }
    const [name = "", ...rest] = line.split(" ");
    const value = rest.join(" ");
    const about = commit === null ? undefined : commits[commit];
    if (/^[\da-f]{40,}$/.test(name)) {
      if (!places.has(name))
        places.set(name, /^0+$/.test(name) ? null : commits.push({ hash: name, author: "", at: 0, subject: "" }) - 1);
      commit = places.get(name)!;
    } else if (about && name === "author") about.author = value;
    else if (about && name === "committer-time") about.at = Number(value) * 1000;
    else if (about && name === "summary") about.subject = value;
  }
  return { lines, commits, runs };
}
