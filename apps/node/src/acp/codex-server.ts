import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { answerOf, isWindows, withSearchPath } from "../programs";

/** Where the terminals and the background server of Codex meet. */
export const codexSocket = (): string =>
  join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "app-server-control/app-server-control.sock");

const START_MS = 10_000;
const REACH_MS = 3000;
const IS_ON = /^daemon_auto_start\s.*\btrue\s*$/m;

/**
 * The background server of Codex, which is started for this as a terminal would. Undefined: there is none, or the
 * person has turned it off, and their terminals are on their own then.
 */
export async function reachCodex(codex: string, path: string): Promise<WebSocket | undefined> {
  const there = await reach(path);
  if (there) return there;
  const env = withSearchPath(process.env);
  const features = await answerOf([codex, "features", "list"], env, REACH_MS);
  if (!features || !IS_ON.test(features.text)) return undefined;
  await answerOf([codex, "app-server", "daemon", "start"], env, START_MS);
  return reach(path);
}

function reach(path: string): Promise<WebSocket | undefined> {
  if (!existsSync(path)) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const socket = new WebSocket(`ws+unix://${path}:/`);
    const late = setTimeout(() => socket.close(), REACH_MS);
    socket.onopen = () => {
      clearTimeout(late);
      resolve(socket);
    };
    socket.onclose = () => {
      clearTimeout(late);
      resolve(undefined);
    };
  });
}

const quoted = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`;

/** The adapter starts one program and gives it words of its own: so there is a file that says the rest. */
export function placeLine(file: string, command: string[], codex: string): string {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `#!/bin/sh\nexec ${[...command, codex].map(quoted).join(" ")} "$@"\n`, { mode: 0o700 });
  return file;
}

/** Codex has such a server on a Mac and on Linux. */
export const canShare = !isWindows;
