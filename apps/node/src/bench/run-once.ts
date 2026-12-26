import { beginning } from "@veynode/protocol/printed";

import { codeOf, endGroup, isWindows, outside, OWN_GROUP, shell, shellCommand, withSearchPath } from "../programs";

/** As long as Claude Code gives a command. */
const MOST_MS = 120_000;
/** So much of what it prints is kept of each: the agent has to read it. */
const MOST = 30_000;

/** One command of the person's in their shell, and what it printed. For who waits for nothing it may ask. */
export async function runOnce(
  command: string,
  cwd: string,
  { ms = MOST_MS, signal }: { ms?: number; signal?: AbortSignal } = {},
): Promise<{ stdout: string; stderr: string }> {
  // `detached`: what it started can be ended with it.
  const child = Bun.spawn(outside(commandOf(command)), {
    cwd,
    env: withSearchPath(process.env),
    ...{ stdin: "ignore", stdout: "pipe", stderr: "pipe", detached: OWN_GROUP, windowsHide: true },
  });
  const [stdout, stderr] = [new Kept(), new Kept()];
  let timer: Timer | undefined;
  const late = new Promise<"late">((resolve) => {
    const end = () => {
      // At once: the node may be about to stop.
      endGroup(child);
      resolve("late");
    };
    timer = setTimeout(end, ms);
    signal?.addEventListener("abort", end, { once: true });
  });
  const said = Promise.all([stdout.read(child.stdout), stderr.read(child.stderr)]);
  const isLate = (await Promise.race([said, late])) === "late";
  clearTimeout(timer);
  const notes: string[] = [];
  if (isLate) {
    notes.push(signal?.aborted ? "Stopped" : `Stopped after ${Math.round(ms / 1000)} seconds`);
  } else {
    const code = await codeOf(child);
    if (code) notes.push(`Exit code ${code}`);
  }
  return { stdout: stdout.text, stderr: [stderr.text, ...notes].filter(Boolean).join("\n") };
}

/**
 * PowerShell writes in the old letters of the country, and says of a program that failed only that it did. Ended at once,
 * it would also lose a table that it still lays out, and all after that: `Out-Default` waits for it.
 */
function commandOf(command: string): string[] {
  if (!isWindows) return [shell(), "-l", "-c", command];
  const [program = "", ...options] = shellCommand();
  if (options.length === 0) return [program, "/d", "/s", "/c", command];
  const before = "$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)\n. {";
  const after =
    "$veynodeDone = $? } | Out-Default\nif (-not $veynodeDone) { if ($LASTEXITCODE) { exit $LASTEXITCODE } exit 1 }";
  return [
    program,
    ...options,
    "-NonInteractive",
    "-OutputFormat",
    "Text",
    "-Command",
    [before, command, after].join("\n"),
  ];
}

class Kept {
  text = "";
  async read(stream: ReadableStream<Uint8Array>): Promise<void> {
    const decoder = new TextDecoder();
    for await (const chunk of stream) {
      if (this.text.length > MOST) continue;
      this.text += decoder.decode(chunk, { stream: true });
      if (this.text.length > MOST) this.text = `${beginning(this.text, MOST)}\n(The rest is left out)`;
    }
  }
}
