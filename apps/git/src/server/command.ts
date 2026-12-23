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

/** Runs Git with these arguments, never through a shell. Nobody is there to answer it: it fails instead of asking. */
export async function git(
  cwd: string,
  args: string[],
  { input, timeout = 30_000, env }: Options = {},
): Promise<Buffer> {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !PINS.includes(name)));
  // Paths are paths, not patterns; and looking must not write to the index, which is watched.
  const literal = WITH_HOOKS.includes(args[0] ?? "") ? [] : ["--literal-pathspecs"];
  const child = Bun.spawn(["git", ...literal, "--no-optional-locks", ...args], {
    cwd,
    env: { ...inherited, GIT_TERMINAL_PROMPT: "0", GIT_EDITOR: "true", ...env },
    stdin: input === undefined ? "ignore" : Buffer.from(input),
    stdout: "pipe",
    stderr: "pipe",
    timeout,
  });
  const [out, said, code] = await Promise.all([
    new Response(child.stdout).arrayBuffer(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  const output = Buffer.from(out);
  if (child.signalCode) throw new GitError(`git ${args[0]} took too long and was stopped`);
  if (code !== 0)
    throw new GitError(explain(said || output.toString()) || `git ${args[0]} failed`, code, output.toString());
  return output;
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
