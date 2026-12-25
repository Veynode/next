import { existsSync, readFileSync, rmSync, statSync } from "node:fs";

import { isWindows } from "../programs";
import { replaceFile } from "../store/json-file";

/**
 * What the node starts beside itself, so that it goes on when the node restarts, and how the two meet: at a socket in
 * Veynode's folder. The terminals are in one (terminal-host.ts), the agents in another (acp/agent-host.ts).
 */

const CHECK_MS = 30_000;
const START_MS = 10_000;
const TRY_MS = 25;
/** One that was killed leaves its port behind, and whoever has that now may say nothing. */
const HELLO_MS = 3000;

/**
 * Windows has no socket that a program can look for like a file. There it is a port, and this a file with what has to be
 * said to it, for any other account can reach a port.
 */
export const meetingPlace = (name: string, windows = isWindows) => `${name}.${windows ? "json" : "sock"}`;
const isPort = (path: string) => path.endsWith(".json");
type Port = { port: number; token: string };

/** It throws when the file is not whole. */
function addressOf(path: string): string {
  if (!isPort(path)) return `ws+unix://${path}`;
  const { port, token } = JSON.parse(readFileSync(path, "utf8")) as Port;
  return `ws://127.0.0.1:${port}/${token}`;
}

type Hosting<T> = {
  version: number;
  most: number;
  /** What belongs to one that has just connected. */
  begin: () => T;
  onMessage: (client: Bun.ServerWebSocket<T>, message: string | Buffer) => void;
  onClose: (client: Bun.ServerWebSocket<T>) => void;
  /** There is still something to do. */
  isNeeded: () => boolean;
  /** Ends what runs in it. */
  onStop: () => void;
};

/** Waits at `path` for the node, until it is not needed any more. `check` looks at once whether it is. */
export function serveAt<T>(path: string, hosting: Hosting<T>): { check: () => void; stop: () => never } {
  const { version, most, begin, onMessage, onClose, isNeeded, onStop } = hosting;
  // One that was killed has left its own.
  rmSync(path, { force: true });
  // Whoever can write to the socket can run programs here. What is started gets the usual mask back.
  const mask = process.umask(0o177);
  const token = crypto.randomUUID() + crypto.randomUUID();
  const { port } = Bun.serve<T>({
    ...(isPort(path) ? { hostname: "127.0.0.1", port: 0 } : { unix: path }),
    fetch(request: Request, server: Bun.Server<T>) {
      if (isPort(path) && new URL(request.url).pathname !== `/${token}`)
        return new Response("Forbidden", { status: 403 });
      if (server.upgrade(request, { data: begin() } as never)) return undefined;
      return new Response("This is a WebSocket", { status: 426 });
    },
    websocket: {
      idleTimeout: 0,
      maxPayloadLength: most,
      open: (client) => void client.send(JSON.stringify({ version })),
      message: onMessage,
      close: onClose,
    },
  });
  process.umask(mask);
  if (isPort(path)) replaceFile(path, JSON.stringify({ port: port!, token } satisfies Port));

  const { ino } = statSync(path);
  const isMine = () => statSync(path, { throwIfNoEntry: false })?.ino === ino;
  const stop = (): never => {
    onStop();
    // Not another one's, which has taken its place.
    if (isMine()) rmSync(path, { force: true });
    process.exit(0);
  };
  /** Veynode's folder was removed, or there is nothing left to do. */
  const check = () => {
    if (!isMine() || !isNeeded()) stop();
  };
  setInterval(check, CHECK_MS);
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, stop);
  return { check, stop };
}

/** The one that waits at `path`, or a new one. `command` starts it, and gets the path as well. `what`: for an error. */
export async function reachOrStart(path: string, version: number, command: string[], what: string): Promise<WebSocket> {
  const there = await reach(path, version);
  if (there) return there;
  const [program, ...args] = command;
  if (!program) throw new Error(`${what} cannot be started here`);
  const host = Bun.spawn([program, ...args, path], {
    cwd: "/",
    env: process.env,
    stdio: ["ignore", "ignore", "ignore"],
    // It leads a session of its own: what ends the node does not end it.
    detached: true,
  });
  host.unref();
  for (const until = Date.now() + START_MS; Date.now() < until && host.exitCode === null; await Bun.sleep(TRY_MS)) {
    const socket = await reach(path, version);
    if (socket) return socket;
  }
  host.kill();
  throw new Error(`${what} could not be started`);
}

/** Nothing if no host answers. One of another version is ended first. */
export async function reach(path: string, version: number): Promise<WebSocket | undefined> {
  if (!existsSync(path)) return undefined;
  let address: string;
  try {
    address = addressOf(path);
  } catch {
    return undefined;
  }
  const socket = new WebSocket(address);
  socket.binaryType = "arraybuffer";
  const gone = new Promise<undefined>((resolve) => (socket.onclose = () => resolve(undefined)));
  const hello = new Promise<string>((resolve) => (socket.onmessage = ({ data }) => resolve(String(data))));
  const late = setTimeout(() => socket.close(), HELLO_MS);
  const said = await Promise.race([hello, gone]);
  clearTimeout(late);
  if (said === undefined) return undefined;
  if ((JSON.parse(said) as { version?: number }).version === version) return socket;
  // This and the hello are the same in all versions.
  socket.send(JSON.stringify({ do: "stop" }));
  return gone;
}
