import { packFrame, packOutput, readFrame } from "@veynode/protocol";
import type { ServerWebSocket } from "bun";
import { rmSync, statSync } from "node:fs";

import { type Grid, Terminal, type Watching } from "./terminal";

/**
 * A node ends a host of another version, and the shells in it, and starts its own. So raise it when one would take what
 * the other says for something else, and only then: a request it does not know, a host answers with nothing.
 * `version` and `stop` themselves stay as they are.
 */
export const HOST_VERSION = 1;

/** With an `id` it is answered. What is typed comes as a frame, with the channel of the `watch`. */
export type HostRequest = { id?: number } & (
  | ({ do: "watch"; channel: number; terminal: string; cwd: string; after: number } & Grid)
  | ({ do: "resize"; channel: number } & Grid)
  | { do: "ack"; channel: number; bytes: number }
  | { do: "leave"; channel: number }
  | { do: "restart"; terminal: string; cwd: string }
  | { do: "read"; terminal: string }
  | { do: "asks"; terminal: string }
  | { do: "reader"; terminal: string }
  | { do: "enter"; terminal: string; secret: string; askedAt: number }
  | { do: "end"; terminal: string }
  /** Ends every other. */
  | { do: "keep"; terminals: string[] }
  | { do: "stop" }
);
/**
 * `output`: null when no page has shown the terminal yet, so there is no shell. `askedAt`: null when nothing in it waits
 * for what it does not show. `reader`: the shell, null when it is surely not at its prompt.
 */
type HostAnswer = {
  ended?: boolean;
  output?: string | null;
  askedAt?: number | null;
  reader?: number | null;
  entered?: boolean;
};
/** What is printed comes as a frame. `ended` in an answer: how the terminal is, elsewhere: which one it is. */
export type HostMessage = { version: number } | ({ id: number; error?: string } & HostAnswer) | { ended: string };

const CHECK_MS = 30_000;
const MAX_MESSAGE_BYTES = 64 * 1024 * 1024;

type Client = ServerWebSocket<Map<number, Watching>>;

/**
 * Runs the terminals in a process of their own, so that they go on when the node restarts. The node starts it and
 * speaks to it through a socket in Veynode's folder. It ends by itself when no shell runs and no page shows one.
 */
export function hostTerminals(path: string): void {
  const terminals = new Map<string, Terminal>();
  const clients = new Set<Client>();
  const say = (client: Client, message: HostMessage) => void client.send(JSON.stringify(message));

  const terminalOf = (id: string, cwd: string) => {
    const terminal =
      terminals.get(id) ?? new Terminal(cwd, () => clients.forEach((client) => say(client, { ended: id })));
    terminals.set(id, terminal);
    return terminal;
  };
  const end = (id: string) => {
    terminals.get(id)?.end();
    terminals.delete(id);
  };
  const stop = () => {
    for (const id of [...terminals.keys()]) end(id);
    // Not another one's, which has taken its place.
    if (isMine()) rmSync(path, { force: true });
    process.exit(0);
  };

  function answer(request: HostRequest, client: Client): HostAnswer {
    const channels = client.data;
    switch (request.do) {
      case "watch": {
        const { channel, terminal, cwd, after, cols, rows } = request;
        const one = terminalOf(terminal, cwd);
        const watching = one.watch(
          after,
          { cols, rows },
          (output) => void client.send(packFrame(channel, packOutput(output))),
        );
        channels.set(channel, watching);
        return { ended: one.ended };
      }
      case "resize":
        channels.get(request.channel)?.resize({ cols: request.cols, rows: request.rows });
        return {};
      case "ack":
        channels.get(request.channel)?.ack(request.bytes);
        return {};
      case "leave":
        channels.get(request.channel)?.leave();
        channels.delete(request.channel);
        return {};
      case "restart":
        terminalOf(request.terminal, request.cwd).restart();
        return {};
      case "read":
        return { output: terminals.get(request.terminal)?.read() ?? null };
      case "asks":
        return { askedAt: terminals.get(request.terminal)?.asksAt ?? null };
      case "reader":
        return { reader: terminals.get(request.terminal)?.reader ?? null };
      case "enter":
        return { entered: terminals.get(request.terminal)?.enter(request.secret, request.askedAt) ?? false };
      case "end":
        end(request.terminal);
        return {};
      case "keep":
        for (const id of [...terminals.keys()]) if (!request.terminals.includes(id)) end(id);
        return {};
      case "stop":
        return stop();
    }
  }

  // One that was killed has left its own.
  rmSync(path, { force: true });
  // Whoever can write to the socket can run programs here. The shells get the usual mask back.
  const mask = process.umask(0o177);
  Bun.serve<Map<number, Watching>>({
    unix: path,
    fetch: (request, server) =>
      server.upgrade(request, { data: new Map() }) ? undefined : new Response("This is a WebSocket", { status: 426 }),
    websocket: {
      idleTimeout: 0,
      maxPayloadLength: MAX_MESSAGE_BYTES,
      open(client) {
        clients.add(client);
        say(client, { version: HOST_VERSION });
      },
      message(client, message) {
        if (typeof message !== "string") {
          const { channel, payload } = readFrame(message);
          return client.data.get(channel)?.type(payload);
        }
        const request = JSON.parse(message) as HostRequest;
        const { id } = request;
        try {
          const result = answer(request, client);
          if (id !== undefined) say(client, { id, ...result });
        } catch (error) {
          if (id !== undefined) say(client, { id, error: error instanceof Error ? error.message : String(error) });
        }
      },
      close(client) {
        clients.delete(client);
        for (const watching of client.data.values()) watching.leave();
        check();
      },
    },
  });
  process.umask(mask);

  const { ino } = statSync(path);
  const isMine = () => statSync(path, { throwIfNoEntry: false })?.ino === ino;
  /** Veynode's folder was removed, or there is nothing left to do. */
  const check = () => {
    const runs = [...terminals.values()].some(({ running }) => running);
    const shown = [...clients].some(({ data }) => data.size > 0);
    if (!isMine() || !(runs || shown)) stop();
  };
  setInterval(check, CHECK_MS);
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, stop);
}
