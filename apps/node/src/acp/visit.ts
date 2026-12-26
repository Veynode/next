import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { removeFolder } from "../store/held";
import type { AgentProgram } from "./agents";
import type { AgentConnection, AgentHandlers } from "./connection";

export const NOBODY: AgentHandlers = {
  onUpdate: () => {},
  onPermission: () => Promise.resolve({ outcome: { outcome: "cancelled" } }),
  onQuestion: () => Promise.resolve({ action: "cancel" }),
  onExit: () => {},
};

/** Something short with an agent that runs only for that. */
export async function visit<T>(
  program: AgentProgram,
  ms: number,
  handlers: AgentHandlers,
  work: (connection: AgentConnection, cwd: string) => Promise<T>,
  stopped?: AbortSignal,
): Promise<T> {
  // Only now: see the session's `#start`.
  const { connectAgent } = await import("./connection");
  if (stopped?.aborted) throw new Error(`The sign-in to ${program.name} was stopped`);
  const cwd = mkdtempSync(join(tmpdir(), "veynode-agent-"));
  const process = new AbortController();
  const { promise: over, reject } = Promise.withResolvers<never>();
  const late = setTimeout(() => reject(new Error(`${program.name} does not answer`)), ms);
  stopped?.addEventListener("abort", () => reject(new Error(`The sign-in to ${program.name} was stopped`)));
  try {
    const connecting = connectAgent(program, cwd, process.signal, handlers);
    const working = connecting.then((connection) => work(connection, cwd));
    return await Promise.race([over, working]);
  } finally {
    clearTimeout(late);
    process.abort();
    // The agent has only just been told to end.
    void removeFolder(cwd).catch(() => {});
  }
}
