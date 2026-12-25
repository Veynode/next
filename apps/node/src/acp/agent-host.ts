import { serveAt } from "../bench/host";
import { type AgentProcess, type Command, startAgent } from "./agent-process";

/** As with the terminals: one of another version is ended by the node, and the agents in it. */
export const HOST_VERSION = 1;
/** An agent waits this long for the node to come back. An update of a slow computer takes a minute or two. */
export const HOLD_MS = 5 * 60_000;

/**
 * Each agent has a connection of its own. What goes to it and comes from it is in frames, all else in these. What comes is
 * in whole lines: so none is torn when the node goes.
 */
export type HostRequest =
  | ({ do: "start"; key: string } & Command)
  /** Goes on with one that was held. Nothing comes from it before `go`. */
  | { do: "take"; key: string }
  | { do: "go" }
  /** Nothing comes any more after the answer. */
  | { do: "pause" }
  /** It waits for the next node. `state`: what that one has to know. */
  | { do: "hold"; state: string }
  | { do: "end"; how?: "hangs" | undefined }
  | { do: "stop" };
export type HostMessage =
  | { version: number }
  | { did: "start" | "pause" | "hold" }
  /** Null: there is none. */
  | { did: "take"; state: string | null }
  | { failed: string }
  | { ended: string };

const NEWLINE = 10;
/** A prompt may have many pictures in it. */
const MOST_BYTES = 256 * 1024 * 1024;

type Kept = {
  process: AgentProcess;
  writer: WritableStreamDefaultWriter<Uint8Array>;
  client: Client | undefined;
  /** What it said while nobody listened. Undefined: somebody does. */
  waiting: Uint8Array[] | undefined;
  state: string | undefined;
  late: Timer | undefined;
  isEnding: boolean;
};
type Client = Bun.ServerWebSocket<{ key?: string }>;

/** Runs the agents in a process of their own, so that they go on when the node restarts. It ends when it has none. */
export function hostAgents(path: string): void {
  const agents = new Map<string, Kept>();
  const clients = new Set<Client>();
  const say = (client: Client | undefined, message: HostMessage) => void client?.send(JSON.stringify(message));

  function end(key: string, how?: "hangs") {
    const kept = agents.get(key);
    if (!kept || kept.isEnding) return;
    kept.isEnding = true;
    clearTimeout(kept.late);
    void kept.process.end(how).then(() => gone(key));
  }

  /** It is over, whoever ended it. */
  async function gone(key: string) {
    const kept = agents.get(key);
    if (!kept) return;
    agents.delete(key);
    clearTimeout(kept.late);
    say(kept.client, { ended: await kept.process.lastWords() });
    host.check();
  }

  async function listen(key: string, kept: Kept) {
    let begun: Uint8Array[] = [];
    for await (const chunk of kept.process.output) {
      const cut = chunk.lastIndexOf(NEWLINE) + 1;
      if (cut === 0) {
        begun.push(chunk);
        continue;
      }
      const lines = Buffer.concat([...begun, chunk.subarray(0, cut)]);
      begun = cut < chunk.length ? [chunk.slice(cut)] : [];
      if (kept.waiting) kept.waiting.push(lines);
      else kept.client?.send(lines);
    }
    await kept.process.exited;
    await gone(key);
  }

  function start({ key, ...command }: Extract<HostRequest, { do: "start" }>, client: Client) {
    const process = startAgent(command);
    const kept: Kept = {
      ...{ process, writer: process.input.getWriter(), client, isEnding: false },
      ...{ waiting: undefined, state: undefined, late: undefined },
    };
    agents.set(key, kept);
    client.data.key = key;
    say(client, { did: "start" });
    void listen(key, kept).catch(() => gone(key));
  }

  function hear(client: Client, request: HostRequest) {
    if (request.do === "stop") return host.stop();
    if (request.do === "start") return start(request, client);
    if (request.do === "take") {
      const kept = agents.get(request.key);
      const isThere = kept?.state !== undefined && !kept.client && !kept.isEnding;
      say(client, { did: "take", state: isThere ? kept.state! : null });
      if (!isThere) return;
      clearTimeout(kept.late);
      kept.state = undefined;
      kept.client = client;
      client.data.key = request.key;
      return;
    }
    const { key = "" } = client.data;
    const kept = agents.get(key);
    if (!kept) return;
    switch (request.do) {
      case "go": {
        const { waiting = [] } = kept;
        kept.waiting = undefined;
        for (const lines of waiting) client.send(lines);
        return;
      }
      case "pause":
        kept.waiting ??= [];
        return say(client, { did: "pause" });
      case "hold":
        kept.state = request.state;
        kept.waiting ??= [];
        kept.client = undefined;
        delete client.data.key;
        kept.late = setTimeout(() => end(key), HOLD_MS);
        return say(client, { did: "hold" });
      case "end":
        return end(key, request.how);
    }
  }

  const host = serveAt<{ key?: string }>(path, {
    version: HOST_VERSION,
    most: MOST_BYTES,
    begin: () => ({}),
    onMessage(client, message) {
      clients.add(client);
      if (typeof message !== "string") {
        const { writer } = agents.get(client.data.key ?? "") ?? {};
        // It may have ended just now, which is said by itself.
        return void writer?.write(new Uint8Array(message)).catch(() => {});
      }
      try {
        hear(client, JSON.parse(message) as HostRequest);
      } catch (error) {
        say(client, { failed: error instanceof Error ? error.message : String(error) });
      }
    },
    onClose(client) {
      clients.delete(client);
      const { key } = client.data;
      // The node broke down, and does not know any more what it was about.
      if (key !== undefined) {
        const kept = agents.get(key);
        if (kept) kept.client = undefined;
        end(key);
      }
      host.check();
    },
    isNeeded: () => agents.size > 0 || clients.size > 0,
    onStop: () => {
      // Each has a moment to end by itself. What is left then goes with its input.
      for (const key of agents.keys()) end(key);
    },
  });
}
