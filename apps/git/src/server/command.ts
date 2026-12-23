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
      explain(errors.toString() || output.toString()) || `git ${command} failed`,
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

/** The lines that say what went wrong, without the advice for a terminal. */
export function explain(said: string): string {
  const lines = said
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("hint:"));
  const errors = lines.filter((line) => /^(error|fatal|!)/.test(line));
  return (errors.length > 0 ? errors : lines.slice(-5))
    .map((line) => line.replace(/^(error|fatal): /, ""))
    .join("\n")
    .slice(0, LONGEST_MESSAGE);
}
