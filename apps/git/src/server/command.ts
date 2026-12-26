/** Git said no. The message is for the person. */
export class GitError extends Error {
  constructor(
    message: string,
    /** How it ended, and all that it wrote to its output. */
    readonly code?: number,
    readonly output = "",
  ) {
    super(message);
  }
}

type Options = {
  input?: string | Buffer;
  timeout?: number;
  env?: Record<string, string>;
};

const LONGEST_MESSAGE = 400;

/** Set while Git runs one of its hooks. They would turn every command to that repository. */
const PINS = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_PREFIX", "GIT_OBJECT_DIRECTORY"];

/** They run hooks, whose own commands would take each pattern for the name of a file. None of them is given paths. */
const WITH_HOOKS = ["commit", "merge", "cherry-pick", "revert", "rebase", "push", "switch"];

/** Something that a hook has left running may hold on to what Git writes to. Git itself says no more by then. */
const LAST_WORDS_MS = 200;
/** So many times, for what a hook has left running may go on to write for ever. */
const MOST_WORDS = 10;

type Child = Bun.Subprocess<"ignore" | Buffer, "pipe", "pipe">;
/** Those at work with an index of ours, which nobody would make the folder's if this program ended first. */
const withOurIndex = new Set<Child>();

/** Has them end as on a full disk: whoever waits for them takes back what they did, and gives the folder free. */
export function endOurs(): void {
  for (const child of withOurIndex) child.kill();
}

/** Runs Git with these arguments, never through a shell. Nobody is there to answer it: it fails instead of asking. */
export async function git(
  cwd: string,
  args: string[],
  { input, timeout = 30_000, env }: Options = {},
): Promise<Buffer> {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !PINS.includes(name)));
  // Paths are paths, not patterns; and looking must not write to the index, which is watched.
  const command = args.find((arg, i) => arg !== "-c" && args[i - 1] !== "-c") ?? "";
  const literal = WITH_HOOKS.includes(command) ? [] : ["--literal-pathspecs"];
  const child: Child = Bun.spawn(["git", ...literal, "--no-optional-locks", ...args], {
    cwd,
    env: { ...inherited, GIT_TERMINAL_PROMPT: "0", GIT_EDITOR: "true", ...env },
    stdin: input === undefined ? "ignore" : Buffer.from(input),
    stdout: "pipe",
    stderr: "pipe",
    windowsHide: true,
    timeout,
  });
  if (env?.GIT_INDEX_FILE !== undefined) {
    withOurIndex.add(child);
    void child.exited.then(() => withOurIndex.delete(child));
  }
  const [output, errors, code] = await Promise.all([
    hear(child.stdout, child.exited),
    hear(child.stderr, child.exited),
    child.exited,
  ]);
  if (child.signalCode) throw new GitError(`git ${command} took too long and was stopped`);
  if (code !== 0)
    throw new GitError(
      explain(errors.toString(), output.toString()) || `git ${command} failed`,
      code,
      output.toString(),
    );
  return output;
}

/** All that is said until `exited`, and shortly after that. */
async function hear(stream: ReadableStream<Uint8Array>, exited: Promise<unknown>): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  let isDone = false;
  // It is read on after that as well: who writes to what nobody reads is stopped.
  const all = (async () => {
    for await (const part of stream) if (!isDone) parts.push(part);
  })();
  all.catch(() => undefined);
  await Promise.race([all, exited]);
  for (let count = -1, times = 0; count !== parts.length && times < MOST_WORDS; times++) {
    count = parts.length;
    const { promise: silence, resolve } = Promise.withResolvers<void>();
    const timer = setTimeout(resolve, LAST_WORDS_MS);
    const isAll = await Promise.race([all.then(() => true), silence]);
    clearTimeout(timer);
    if (isAll) break;
  }
  isDone = true;
  return Buffer.concat(parts);
}

/** Of what is said to the person in a terminal. */
const ADVICE =
  /^(hint:|Aborting$|To \S+$|Please (commit|move or remove) |Please make sure you have the correct access|and the repository exists\.$|If you are sure you want to delete it)/;
/** What failed, but not why: a hook, the remote or SSH has said that before. */
const VAGUE =
  /^(error: (failed to push some refs|could not fetch )|fatal: Could not read from remote|! \[remote rejected\]|.* exited with code \d)/;
const NOT_PUSHED = /^error: failed to push some refs/;

/** The lines that say what went wrong, without the advice for a terminal. `output`: a hook may have said it there. */
export function explain(said: string, output = ""): string {
  const [lines, others] = [said, output].map((text) =>
    text
      .split(/[\r\n]+/)
      .map((line) => line.replace(/^remote:/, "").trim())
      .filter((line) => line && !ADVICE.test(line)),
  ) as [string[], string[]];
  if (lines.length === 0) return cut(others.slice(-5));
  const isError = (line: string) => /^(error|fatal|!)/.test(line);
  const first = lines.findIndex(isError);
  if (first === -1) return cut(lines.slice(-5));
  const errors = lines.filter(isError);
  const before = lines.slice(0, first);
  let reason: string[] = [];
  if (errors.every((line) => VAGUE.test(line))) {
    // Of all hooks only that of a push has an output of its own. Once the remote has answered it had nothing against it.
    const isHook = errors.some((line) => NOT_PUSHED.test(line)) && !errors.some((line) => line.startsWith("!"));
    reason = isHook && others.length > 0 ? [...before.slice(-3), ...others.slice(-5)] : before.slice(-5);
  }
  // What follows an error belongs to it, such as the names of files.
  return cut([...reason, ...lines.slice(first)]);
}

const cut = (lines: string[]) =>
  lines
    .map((line) => line.replace(/^(error|fatal): /, ""))
    .join("\n")
    .slice(0, LONGEST_MESSAGE);
