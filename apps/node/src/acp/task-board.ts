import type { BackgroundTask, SessionEntry, SessionState, Workflow } from "@veynode/protocol";

import { BackgroundTasks } from "./background-tasks";
import { type ClaudeTaskNews, workflowAfter } from "./claude-workflow";

/** A workflow says more often how it goes than anybody reads. */
const TELL_MS = 500;

type Shown = Pick<SessionState, "tasks" | "endedTasks">;

type Needs = {
  log: (entry: SessionEntry) => void;
  /** Pages are to have this now. It may still come when the session is over. */
  tell: (shown: Shown) => void;
  /** The same without the secrets the person gave. */
  clean: <T>(said: T) => T;
};

/** What the agent of a session does in the background, with how each workflow among it goes, or went. */
export class TaskBoard {
  readonly #tasks = new BackgroundTasks();
  /** Also when they are over: what is said last may come late. */
  readonly #workflows = new Map<string, Workflow>();
  #telling: Timer | undefined;

  constructor(private readonly needs: Needs) {}

  get running(): BackgroundTask[] {
    return this.#tasks.running;
  }

  get shown(): Shown {
    const shown = <T extends BackgroundTask>(task: T): T => {
      const workflow = this.#workflows.get(task.id);
      return this.needs.clean(workflow ? { ...task, workflow } : task);
    };
    return { tasks: this.#tasks.running.map(shown), endedTasks: this.#tasks.ended.map(shown) };
  }

  /** For the next node, when the agent goes on there. */
  get workflows(): [id: string, workflow: Workflow][] {
    return [...this.#workflows];
  }

  set workflows(left: [id: string, workflow: Workflow][]) {
    for (const [id, workflow] of left) this.#workflows.set(id, workflow);
  }

  /** All that runs now. False when nothing did before either. */
  set(tasks: BackgroundTask[]): boolean {
    if (tasks.length === 0 && this.running.length === 0) return false;
    this.#tasks.set(tasks, Date.now());
    this.#endWorkflows(tasks);
    this.#tell();
    return true;
  }

  /** The log gets how a workflow begins and how it ends. What is between is only told, and not at every step of it. */
  hear(news: ClaudeTaskNews): void {
    if (news.status !== undefined) this.#tasks.ends(news.task_id, news.status);
    const before = this.#workflows.get(news.task_id);
    const workflow = workflowAfter(before, news, Date.now());
    if (!workflow) return;
    this.#workflows.set(news.task_id, workflow);
    const isNew = workflow.toolCallId !== before?.toolCallId;
    if (workflow.status !== "running") return this.#log(workflow);
    if (!isNew) return void (this.#telling ??= setTimeout(() => this.#tell(), TELL_MS));
    // A page that has it in the log looks for it here.
    this.#tell();
    this.#log(workflow);
  }

  /** The person has looked at them. */
  see(): void {
    if (this.#tasks.see()) this.#tell();
  }

  /** The person says something: what is over goes. */
  goOn(): void {
    if (this.#tasks.goOn()) this.#tell();
  }

  /** The log is about to end. */
  close(): void {
    this.#endWorkflows([]);
  }

  #tell(): void {
    clearTimeout(this.#telling);
    this.#telling = undefined;
    this.needs.tell(this.shown);
  }

  /** Those that are not among these tasks any more are over, also when nobody said how they ended. */
  #endWorkflows(tasks: BackgroundTask[]): void {
    for (const [id, workflow] of this.#workflows) {
      if (workflow.status !== "running" || tasks.some((task) => task.id === id)) continue;
      const ended: Workflow = { ...workflow, status: "stopped", endedAt: Date.now() };
      this.#workflows.set(id, ended);
      this.#log(ended);
    }
  }

  #log(workflow: Workflow): void {
    const { toolCallId } = workflow;
    this.needs.log({
      type: "update",
      update: { sessionUpdate: "tool_call_update", toolCallId, _meta: { veynode: { workflow } } },
    });
  }
}
