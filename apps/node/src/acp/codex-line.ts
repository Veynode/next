import { createInterface } from "node:readline";

import { codexSocket, reachCodex } from "./codex-server";

/** What the adapter says to Codex, and Codex to it: JSON-RPC, a message a line. */
type Message = {
  id?: string | number;
  method?: string;
  // oxlint-disable-next-line typescript/no-explicit-any -- of many shapes, and only looked at.
  params?: any;
  result?: { turn?: { id?: string } };
};

/** What the adapter has no word for comes as a text of the agent with such an id: see `withElsewhere`. */
export const SAID = "veynode-said:";
export const ANSWERED = "veynode-answered:";

/**
 * What goes both ways between the adapter and the background server of Codex, which others use too. The adapter takes
 * itself for the only one: it leaves out what the person writes, as it was the one that sent it, and does not hear that
 * a question was answered in another window.
 */
export class CodexLine {
  /** The ids of what the adapter itself has sent, and its requests for that. */
  readonly #sent = new Set<string>();
  readonly #begins = new Map<string | number, string>();
  /** Its turns that go on, each with its thread. */
  readonly turns = new Map<string, string>();
  /** What Codex waits for an answer to, and what it needs none for any more. */
  readonly #asked = new Map<string | number, { threadId: string; turnId: string; itemId: string }>();
  readonly #over = new Set<string | number>();
  /** Threads that the adapter has left to open them again with other settings, and its requests for that. */
  readonly #left = new Set<string>();
  readonly #opens = new Map<string | number, string>();

  /** From the adapter. Undefined: Codex does not need it. */
  toCodex(message: Message): Message | undefined {
    const { id, method, params } = message;
    if (id === undefined) return message;
    if (method === undefined) {
      this.#asked.delete(id);
      return this.#over.delete(id) ? undefined : message;
    }
    if (method === "thread/unsubscribe") this.#left.add(params.threadId);
    if (method === "thread/resume" && this.#left.has(params.threadId)) this.#opens.set(id, params.threadId);
    if (method !== "turn/start" && method !== "turn/steer") return message;
    if (method === "turn/start") this.#begins.set(id, params.threadId);
    const clientUserMessageId = params.clientUserMessageId ?? crypto.randomUUID();
    this.#sent.add(clientUserMessageId);
    return { ...message, params: { ...params, clientUserMessageId } };
  }

  /** From Codex, with what is to come after it. */
  toAdapter(message: Message): Message[] {
    const { id, method, params } = message;
    if (method === undefined) {
      const thread = id === undefined ? undefined : this.#begins.get(id);
      const turn = message.result?.turn?.id;
      if (id !== undefined) this.#begins.delete(id);
      if (thread !== undefined && turn !== undefined) this.turns.set(turn, thread);
      const opened = id === undefined ? undefined : this.#opens.get(id);
      if (id !== undefined) this.#opens.delete(id);
      // Another window has it open, so it was never closed. The adapter waits for that, and else gives up. What it is
      // left without are the MCP servers of this chat.
      return opened !== undefined && this.#left.delete(opened) ? [closed(opened), message] : [message];
    }
    if (method === "thread/status/changed" && params.status.type === "notLoaded") this.#left.delete(params.threadId);
    if (id !== undefined) {
      const { threadId, turnId, itemId } = params ?? {};
      if (threadId && itemId) this.#asked.set(id, { threadId, turnId, itemId });
      return [message];
    }
    if (method === "turn/completed") this.turns.delete(params.turn.id);
    if (method === "serverRequest/resolved") {
      const asked = this.#asked.get(params.requestId);
      if (!asked) return [message];
      this.#asked.delete(params.requestId);
      this.#over.add(params.requestId);
      return [message, textOf(asked, `${ANSWERED}${asked.itemId}`, "answered")];
    }
    if (method === "item/started" && params.item.type === "userMessage" && !this.#sent.has(params.item.clientId)) {
      const said = wordsOf(params.item.content);
      if (said) return [message, textOf(params, `${SAID}${params.item.id}`, said)];
    }
    return [message];
  }
}

const closed = (threadId: string): Message => ({
  method: "thread/status/changed",
  params: { threadId, status: { type: "notLoaded" } },
});

const textOf = (
  { threadId, turnId }: { threadId: string; turnId: string },
  itemId: string,
  delta: string,
): Message => ({
  method: "item/agentMessage/delta",
  params: { threadId, turnId, itemId, delta },
});

const wordsOf = (content: { type: string; text?: string; name?: string }[]): string =>
  content
    .map(({ type, text, name }) => text ?? (type === "image" || type === "localImage" ? "[Image]" : (name ?? "")))
    .filter(Boolean)
    .join("\n");

/**
 * Stands in for `codex app-server`, which the adapter starts: with the background server of Codex, where a terminal has
 * the same sessions open, so that each sees at once what is said in the other. Where there is none, it is `codex`
 * itself. `words`: that program, and what the adapter gives it.
 */
export async function lineToCodex([codex = "codex", ...words]: string[]): Promise<number> {
  delete process.env.CODEX_PATH;
  // What it is set to with more words, that server would not know.
  const isPlain = words.length === 1 && words[0] === "app-server";
  const socket = isPlain ? await reachCodex(codex, codexSocket()) : undefined;
  if (!socket) return await Bun.spawn([codex, ...words], { stdio: ["inherit", "inherit", "inherit"] }).exited;

  const line = new CodexLine();
  const { promise: over, resolve: end } = Promise.withResolvers<number>();
  socket.onmessage = ({ data }) => {
    for (const message of line.toAdapter(JSON.parse(String(data))))
      process.stdout.write(`${JSON.stringify(message)}\n`);
  };
  // The adapter then starts this again.
  socket.onclose = () => end(1);
  const lines = createInterface({ input: process.stdin });
  lines.on("line", (text) => {
    const message = text.trim() && line.toCodex(JSON.parse(text));
    if (message) socket.send(JSON.stringify(message));
  });
  const leave = () => {
    // Its own server would end with it, and what that works on.
    for (const [turnId, threadId] of line.turns)
      socket.send(JSON.stringify({ id: `leaves ${turnId}`, method: "turn/interrupt", params: { threadId, turnId } }));
    socket.onclose = () => end(0);
    socket.close();
  };
  lines.on("close", leave);
  process.on("SIGTERM", leave);
  return over;
}
