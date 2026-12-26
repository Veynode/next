import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/** A session of an agent as another program has it, such as the agent's own in a terminal. */
export type Elsewhere = {
  /** When something was last written in it, by whomever. */
  changedAt: number;
  /** Another program has it open. */
  isOpen: boolean;
  /** That one is in the middle of a turn, or waits there for an answer. */
  works: boolean;
};

const home = () => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");
export const claudeSessions = (): string => join(home(), "projects");

/** Claude Code cuts longer names, and adds what cannot be told from here. */
const LONGEST = 200;

/**
 * How that session of Claude Code is now. Both are its own files, which nobody has promised: the log of each session, and
 * a line for each Claude Code that runs. Undefined when there is no such log.
 */
export async function claudeElsewhere(sessionId: string, cwd: string, root = home()): Promise<Elsewhere | undefined> {
  const folder = (await realpath(cwd).catch(() => cwd)).replace(/[^a-zA-Z0-9]/g, "-");
  if (folder.length > LONGEST) return undefined;
  const log = await stat(join(root, "projects", folder, `${sessionId}.jsonl`)).catch(() => undefined);
  if (!log) return undefined;
  const running = join(root, "sessions");
  const names = (await readdir(running).catch(() => [])).filter((name) => /^\d+\.json$/.test(name));
  const others = (await Promise.all(names.map((name) => statusIn(join(running, name), sessionId)))).filter(Boolean);
  return { changedAt: log.mtimeMs, isOpen: others.length > 0, works: others.some((status) => status !== "idle") };
}

/** What a Claude Code that is not Veynode's says it does in that session. */
async function statusIn(path: string, sessionId: string): Promise<string | undefined> {
  try {
    const said = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
    // Those are run by a program such as our adapter.
    if (said.sessionId !== sessionId || String(said.entrypoint).startsWith("sdk")) return undefined;
    // One that was killed leaves its file.
    process.kill(Number(said.pid), 0);
    // An older one does not say it.
    return typeof said.status === "string" ? said.status : "idle";
  } catch {
    return undefined;
  }
}
