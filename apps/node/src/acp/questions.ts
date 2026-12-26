import type {
  Answer,
  Asking,
  Given,
  PermissionOption,
  SessionEntry,
  Takeover,
  ToolCallUpdate,
} from "@veynode/protocol";

import type { Terminals } from "../bench/terminals";
import { askingOf } from "./asking";
import type { Log } from "./log";
import { isOfApp } from "./session-state";

/**
 * Who asks. What the `agent` waits for goes with its turn. An `app` in the conversation has nothing to do with that, and
 * a `takeover`, a `secret`, or a `server` to add, is there until the person has done it or stops the agent.
 */
export type By = "agent" | "app" | "takeover" | "secret" | "server";
type Question = Parameters<typeof askingOf>[0];
/** Puts a secret in its place. */
type Put = (secret: string) => Promise<void>;
type Asked = {
  give: (answer: Given) => void;
  /** The agent waits for the answer itself, and not one of our tools. */
  isOfAgent: boolean;
  by: By;
  asking: Asking;
  /** `runs`: the command in it goes on now. */
  takeover?: (Takeover & { runs?: true | undefined }) | undefined;
  /** It is gone once the person gave one. */
  put?: Put | undefined;
};

type Needs = {
  events: () => Pick<Log, "about" | "open">;
  log: (entry: SessionEntry) => void;
  /** The same without the secrets the person gave. */
  clean: <T>(said: T) => T;
  /** The person stops the turn: its agent need not ask any more. */
  isStopped: () => boolean;
  /** There is one more, or one less. The log has it already, and who asked does not know yet. */
  onChange: () => void;
  /** Only the command of a takeover began, or is not known to run any more. That may be in the middle of a turn. */
  onRuns: () => void;
};

/** What waits in a session for the person's answer. */
export class Questions {
  readonly #asked = new Map<string, Asked>();

  constructor(private readonly needs: Needs) {}

  get isOpen(): boolean {
    return this.#asked.size > 0;
  }

  /** The agent goes on only when it has an answer. */
  get holdsAgent(): boolean {
    return [...this.#asked.values()].some(({ by }) => by === "agent");
  }

  /** Whether the person is waited for. An App can do without them. */
  get wantAnswer(): boolean {
    return [...this.#asked.values()].some(({ by }) => by !== "app");
  }

  /** The one that waits longest, as lists show it. */
  get asking(): Asking | undefined {
    return this.#asked.values().next().value?.asking;
  }

  get takeover(): (NonNullable<Asked["takeover"]> & { requestId: string }) | undefined {
    for (const [requestId, { takeover }] of this.#asked) if (takeover) return { ...takeover, requestId };
    return undefined;
  }

  /** One of our tools waits for the answer, which only this node can give it. */
  get needNode(): boolean {
    return [...this.#asked.values()].some(({ by }) => by !== "agent" && by !== "app");
  }

  /** The ids of those that the agent asks itself. */
  get ofAgent(): string[] {
    return [...this.#asked].flatMap(([id, { isOfAgent }]) => (isOfAgent ? id : []));
  }

  /** What the agent itself asks. It may have done so before the node was started again: then the person sees that one. */
  askOfAgent(question: (requestId: string) => Question, signal?: AbortSignal): Promise<Given> {
    const now = question("");
    const { open } = this.needs.events();
    const known = open.find(({ requestId, ...one }) => !this.#asked.has(requestId) && isSame(one, now));
    return this.#ask(question, "agent", { known: known?.requestId, signal });
  }

  ask(question: (requestId: string) => Question, by: By = "agent", signal?: AbortSignal, put?: Put): Promise<Given> {
    return this.#ask(question, by, { signal, put });
  }

  /** `known`: only of what the agent asks itself. The log has that one already. */
  #ask(
    question: (requestId: string) => Question,
    by: By,
    of: { signal: AbortSignal | undefined } & ({ known: string | undefined } | { put: Put | undefined }),
  ): Promise<Given> {
    const isOfAgent = "known" in of;
    const { known, signal, put } = { known: undefined, put: undefined, ...of };
    const { events, log, clean, isStopped, onChange } = this.needs;
    if (isStopped() && by !== "app") return Promise.resolve({ kind: "cancelled" });
    const requestId = known ?? crypto.randomUUID();
    // The lists have it too.
    const entry = clean(question(requestId));
    const before = entry.type === "permission" ? events().about(entry.toolCall.toolCallId) : [];
    const asking = askingOf(entry, before, Date.now());
    if (known === undefined) log(entry);
    return new Promise((resolve) => {
      const give = (answer: Given) => {
        this.#asked.delete(requestId);
        log({ type: "answer", requestId, answer });
        onChange();
        resolve(answer);
      };
      const takeover = entry.type === "takeover" ? entry.takeover : undefined;
      this.#asked.set(requestId, { give, isOfAgent, by, asking, takeover, put });
      signal?.addEventListener("abort", () => this.#asked.has(requestId) && give({ kind: "cancelled" }));
      onChange();
    });
  }

  /**
   * Asks in a step of its own, which ends with the answer: the option they chose, or undefined when nobody answered.
   * `does`: what a yes does at once. The step goes on until then, and says what went wrong.
   */
  async askInStep(
    step: Pick<ToolCallUpdate, "title" | "_meta">,
    text: string,
    options: PermissionOption[],
    by?: By,
    signal?: AbortSignal,
    does?: () => Promise<void>,
  ): Promise<string | undefined> {
    const toolCallId = crypto.randomUUID();
    const toolCall: ToolCallUpdate = {
      ...step,
      toolCallId,
      kind: "other",
      status: "in_progress",
      content: [{ type: "content", content: { type: "text", text } }],
    };
    const answer = await this.ask((requestId) => ({ type: "permission", requestId, toolCall, options }), by, signal);
    const chosen = answer.kind === "option" ? answer.optionId : undefined;
    const isAllowed = options.some(({ optionId, kind }) => optionId === chosen && kind.startsWith("allow"));
    const end = (update: Pick<ToolCallUpdate, "status" | "content">) =>
      this.needs.log({ type: "update", update: { sessionUpdate: "tool_call_update", toolCallId, ...update } });
    try {
      if (isAllowed) await does?.();
    } catch (error) {
      const why = `This did not work: ${(error as Error).message}`;
      end({ status: "failed", content: [{ type: "content", content: { type: "text", text: why } }] });
      throw error;
    }
    end({ status: isAllowed ? "completed" : "failed" });
    return chosen;
  }

  answer(requestId: string, answer: Answer): void {
    const asked = this.#asked.get(requestId);
    if (!asked) throw new Error("This question is no longer open");
    if (asked.by === "secret" && !(asked.put && answer.kind === "decline")) throw new Error("This is no answer to it");
    asked.give(answer);
  }

  /** Starts the command the agent asks for. When it is over the agent hears so, if the person did not say it before. */
  runCommand(requestId: string, terminals: Pick<Terminals, "run" | "isOver">): void {
    const asked = this.#asked.get(requestId);
    const { terminal } = asked?.takeover ?? {};
    if (!asked?.takeover || terminal?.command === undefined) throw new Error("This question is no longer open");
    // Pressed twice, or on two devices.
    if (asked.takeover.runs) return;
    terminals.run(terminal.tabId);
    asked.takeover = { ...asked.takeover, runs: true };
    this.needs.onRuns();
    void terminals
      .isOver(terminal.tabId, () => this.#asked.get(requestId) === asked)
      // Its tab was closed.
      .catch(() => false)
      .then((isOver) => {
        if (isOver) return asked.give({ kind: "handed_back", done: true, ended: true });
        if (this.#asked.get(requestId) !== asked) return;
        // Nobody knows when it ends. The person can still say how it went.
        asked.takeover = { ...asked.takeover!, runs: undefined };
        this.needs.onRuns();
      });
  }

  /** How it went with the server that the person is to sign in to, once that is known. */
  serverWent(server: string, done: boolean): void {
    for (const { takeover, give } of [...this.#asked.values()])
      if (takeover?.server === server) give({ kind: "handed_back", done });
  }

  /** Puts a secret where the question says, once. An error says why it is not there. */
  async giveSecret(requestId: string, secret: string): Promise<void> {
    const asked = this.#asked.get(requestId);
    const put = asked?.put;
    if (!put) throw new Error("This question is no longer open");
    asked.put = undefined;
    let done = false;
    try {
      await put(secret);
      done = true;
    } finally {
      // Not when the agent was stopped meanwhile.
      if (this.#asked.has(requestId)) asked.give({ kind: "given", done });
    }
  }

  /** Nobody can answer them any more. */
  drop(...of: By[]): void {
    for (const { give, by } of [...this.#asked.values()]) if (of.includes(by)) give({ kind: "cancelled" });
  }

  /** Of a node that stopped while they were open. Whether the agent asked one: an App asks also when it rests.
   * `but`: those that the agent goes on asking. */
  closeOld(but: string[] = []): boolean {
    const open = this.needs.events().open.filter(({ requestId }) => !but.includes(requestId));
    for (const { requestId } of open) this.needs.log({ type: "answer", requestId, answer: { kind: "cancelled" } });
    return open.some((event) => event.type !== "permission" || !isOfApp(event.toolCall));
  }
}

/** Whether the agent asks the same as before. How the step is called may be another now. */
function isSame(one: Omit<Question, "requestId">, other: Question): boolean {
  const about = (asked: object) => {
    const { toolCall, toolCallId, message } = asked as Partial<Record<"toolCallId" | "message", string>> & {
      toolCall?: ToolCallUpdate;
    };
    return JSON.stringify([toolCall?.toolCallId, toolCallId, message]);
  };
  return one.type === other.type && about(one) === about(other);
}
