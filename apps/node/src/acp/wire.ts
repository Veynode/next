import { type AnyMessage, methods, RequestError, type Stream } from "@agentclientprotocol/sdk";
import { MCP_MESSAGE_METHOD, type McpMessageParams } from "@agentclientprotocol/sdk/unstable";

import { CLAUDE_MESSAGE, type ClaudeMessage } from "./claude-context";
import { ENDED, UNLISTED } from "./claude-tasks";
import { goalNews } from "./codex-goal";

type Id = string | number | null;
type Request = Extract<AnyMessage, { id: unknown; method: string }>;
type Notification = Exclude<Extract<AnyMessage, { method: string }>, { id: unknown }>;
type Response = Exclude<AnyMessage, { method: string }>;

/** What the next node has to know of a connection to go on with it, but for what the session knows. */
export type WireState = {
  /** The numbers of its requests begin here: those before were of another node. */
  base: number;
  /** How the agent answered `initialize`. */
  opened: AnyMessage;
  /** What the agent has not answered yet, by number: the method. */
  pending: [id: number, method: string][];
  /** What it asked and nobody has answered. */
  asked: Request[];
  /** What it said of its work in the background, as far as that still holds. */
  told: AnyMessage[];
  /** What came when nobody was to hear it any more. */
  left: AnyMessage[];
};

/** Gives the answer to a call of a tool that the old node had begun: nobody knows how far it came. */
const CUT_OFF =
  "Veynode was restarted while this ran, so nobody knows how far it came. Look what is there before you call it again";

/**
 * Knows what goes on between the node and an agent, so that another node can go on with it: to the agent it is still the
 * same one, and to what is above here (the library of ACP) the agent is a new one.
 */
export class Wire {
  readonly stream: Stream;
  #base: number;
  /** The highest number that was used. */
  #last: number;
  #opening: Id | undefined;
  #opened: AnyMessage | undefined;
  readonly #pending: Map<number, string>;
  readonly #asked = new Map<Id, Request>();
  /** By task, the message that it began. */
  readonly #tasks = new Map<string, AnyMessage>();
  /** Of Claude Code the last of each kind, and of Codex whether it has a goal and works. */
  readonly #lists = new Map<string, AnyMessage>();
  readonly #held: WireState | undefined;
  /** What the old node waited for. */
  readonly #awaited = new Map<string, ReturnType<typeof Promise.withResolvers<unknown>>>();
  #left: AnyMessage[] | undefined;
  /** Nobody listens above here any more. */
  #isClosed = false;
  #incoming!: ReadableStreamDefaultController<AnyMessage>;
  readonly #outgoing: WritableStreamDefaultWriter<AnyMessage>;

  constructor({ readable, writable }: Stream, held?: WireState) {
    this.#held = held;
    this.#base = held?.base ?? 0;
    this.#last = this.#base - 1;
    this.#opened = held?.opened;
    this.#pending = new Map(held?.pending);
    this.#outgoing = writable.getWriter();
    this.stream = {
      readable: new ReadableStream({
        start: (controller) => void (this.#incoming = controller),
        cancel: () => void (this.#isClosed = true),
      }),
      writable: new WritableStream({
        write: (message) => this.#send(message),
        close: () => this.#outgoing.close(),
        abort: (reason) => this.#outgoing.abort(reason),
      }),
    };
    void this.#listen(readable.getReader());
  }

  /** Whether it waits for the answer to such a request. */
  waitsFor(method: string): boolean {
    return [...this.#pending.values()].includes(method);
  }

  /** The answer to what the old node asked. */
  answerTo<T>(method: string): Promise<T> {
    const awaited = this.#awaited.get(method) ?? Promise.withResolvers<unknown>();
    this.#awaited.set(method, awaited);
    // Whoever wants it asks for it in a moment.
    awaited.promise.catch(() => {});
    return awaited.promise as Promise<T>;
  }

  /** Nothing goes up from here any more: it is for the next node. */
  hold(): void {
    this.#left ??= [];
  }

  /** Undefined while the agent is not ready. */
  get state(): WireState | undefined {
    if (!this.#opened) return undefined;
    return {
      base: this.#last + 1,
      opened: this.#opened,
      pending: [...this.#pending],
      asked: [...this.#asked.values()],
      told: [...this.#tasks.values(), ...this.#lists.values()],
      left: this.#left ?? [],
    };
  }

  /** What is still open from the old node comes now. */
  replay(): void {
    const { told, asked, left } = this.#held ?? { told: [], asked: [], left: [] };
    for (const message of [...told, ...asked]) this.#hear(message, true);
    for (const message of left) this.#hear(message);
  }

  async #listen(reader: ReadableStreamDefaultReader<AnyMessage>): Promise<void> {
    let why: unknown;
    try {
      for (let read = await reader.read(); !read.done; read = await reader.read())
        if (this.#left) this.#left.push(read.value);
        else this.#hear(read.value);
    } catch (error) {
      why = error;
    }
    for (const { reject } of this.#awaited.values()) reject(why ?? new Error("The agent has ended"));
    if (this.#isClosed) return;
    this.#isClosed = true;
    if (why === undefined) this.#incoming.close();
    else this.#incoming.error(why);
  }

  async #send(message: AnyMessage): Promise<void> {
    if ("method" in message && "id" in message) {
      const { id, method } = message;
      if (method === methods.agent.initialize) {
        // It is open, and says that only once.
        if (this.#held) return this.#give({ ...this.#held.opened, id } as AnyMessage);
        this.#opening = id;
      }
      if (typeof id !== "number") return await this.#outgoing.write(message);
      this.#last = id + this.#base;
      this.#pending.set(this.#last, method);
      return await this.#outgoing.write({ ...message, id: this.#last });
    }
    if (!("method" in message)) this.#asked.delete(message.id);
    else if (message.method === "$/cancel_request") {
      const { requestId } = message.params as { requestId?: unknown };
      if (typeof requestId === "number")
        return await this.#outgoing.write({ ...message, params: { requestId: requestId + this.#base } });
    }
    await this.#outgoing.write(message);
  }

  #hear(message: AnyMessage, isOld = false): void {
    if (!("method" in message)) return this.#hearAnswer(message);
    if ("id" in message) {
      if (isOld && isToolCall(message)) return this.#cutOff(message.id);
      this.#asked.set(message.id, message);
    } else this.#remember(message);
    this.#give(message);
  }

  #hearAnswer(message: Response): void {
    const { id } = message;
    if (typeof id !== "number") return this.#give(message);
    const method = this.#pending.get(id);
    this.#pending.delete(id);
    if (id >= this.#base) {
      if (id === this.#opening) this.#opened = message;
      return this.#give({ ...message, id: id - this.#base });
    }
    if (method === undefined) return;
    void this.answerTo(method);
    const { resolve, reject } = this.#awaited.get(method)!;
    if ("error" in message) reject(new RequestError(message.error.code, message.error.message, message.error.data));
    else resolve(message.result);
  }

  #give(message: AnyMessage): void {
    if (!this.#isClosed) this.#incoming.enqueue(message);
  }

  #cutOff(id: Id): void {
    const result = { resultType: "complete", content: [{ type: "text", text: CUT_OFF }], isError: true };
    // Its outcome is in there once more.
    void this.#outgoing.write({ jsonrpc: "2.0", id, result: { result } }).catch(() => {});
  }

  /** See claude-tasks.ts and codex-goal.ts. */
  #remember(message: Notification): void {
    if (message.method === CLAUDE_MESSAGE) {
      const { message: said } = message.params as ClaudeMessage;
      if ("task_id" in said) return;
      if (said.tasks) this.#lists.set("tasks", message);
      if (said.context_usage) this.#lists.set("context", message);
      return;
    }
    const news = goalNews(message);
    if (news) this.#lists.set(`${"works" in news ? "works" : "goal"} ${news.sessionId}`, message);
    const { update } = (message.params ?? {}) as { update?: Record<string, unknown> };
    if (!String(update?.sessionUpdate).startsWith("async_task_")) return;
    const id = String(update!.asyncTaskId);
    if (UNLISTED.has(String(update!.taskType))) this.#tasks.set(id, message);
    else if (ENDED.has(String(update!.state))) this.#tasks.delete(id);
  }
}

function isToolCall({ method, params }: Request): boolean {
  return method === MCP_MESSAGE_METHOD && (params as McpMessageParams).method === "tools/call";
}
