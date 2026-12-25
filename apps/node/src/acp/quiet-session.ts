import type { Answer, PermissionOption, SessionEntry, ToolCallUpdate } from "@veynode/protocol";

import type { SessionRecord } from "../store/session-store";
import { type Around, BaseSession } from "./base-session";
import type { State } from "./session-state";

type Given = Extract<SessionEntry, { type: "answer" }>["answer"];

/** A session in which no agent works. Only an App asks the person something here, and the page shows that over the App. */
export class QuietSession extends BaseSession {
  readonly #asked = new Map<string, (answer: Given) => void>();

  constructor(around: Around, record: SessionRecord, main?: ConstructorParameters<typeof BaseSession>[2]) {
    super(around, record, main);
    // The node stopped before they were answered.
    for (const { requestId } of this.events.open)
      this.log({ type: "answer", requestId, answer: { kind: "cancelled" } });
  }

  get state(): State {
    const { main } = this.terminals;
    return {
      ...this.record.state,
      starting: false,
      queue: [],
      tasks: [],
      notes: this.apps.notes,
      ...(main && { terminal: main }),
      bench: this.bench.state,
    };
  }

  override get isAsking(): boolean {
    return this.#asked.size > 0;
  }

  override answer(requestId: string, answer: Answer): void {
    const give = this.#asked.get(requestId);
    if (!give) return super.answer(requestId, answer);
    give(answer);
  }

  /** There is no conversation that would tell what an App did, and one that is used by hand does a lot. */
  protected override log(entry: SessionEntry): void {
    if (entry.type !== "update") super.log(entry);
  }

  protected askForApp(
    toolCall: ToolCallUpdate,
    options: PermissionOption[],
    signal: AbortSignal,
  ): Promise<string | undefined> {
    const { app } = (toolCall._meta?.veynode ?? {}) as { app?: string };
    // Its tab was closed meanwhile: nobody would see the question.
    if (!this.bench.state.tabs.some((tab) => tab.kind === "app" && tab.appId === app))
      return Promise.resolve(undefined);
    const requestId = crypto.randomUUID();
    this.log({ type: "permission", requestId, toolCall, options });
    return new Promise((resolve) => {
      this.#asked.set(requestId, (answer) => {
        this.#asked.delete(requestId);
        this.log({ type: "answer", requestId, answer });
        resolve(answer.kind === "option" ? answer.optionId : undefined);
      });
      signal.addEventListener("abort", () => this.#asked.get(requestId)?.({ kind: "cancelled" }));
    });
  }
}
