import { type BackgroundTask, type BenchTab, canRun, type Running, type SessionState } from "@veynode/protocol";

/** What it takes of a session. */
type Watched = {
  readonly draft: boolean;
  readonly session: { id: string };
  readonly state: Pick<SessionState, "tasks" | "bench">;
};

/** How a workflow goes is told twice a second, and only the chat shows it. */
const withoutAgents = (task: BackgroundTask): BackgroundTask =>
  task.workflow ? { ...task, workflow: { ...task.workflow, tokens: 0, phases: [], agents: [] } } : task;

function withoutIcon(tab: BenchTab): BenchTab {
  if (tab.kind !== "web") return tab;
  const { icon: _, ...rest } = tab;
  return rest;
}

/** What runs beside the chats, told to every page when it is not as it was told last. */
export class RunningBoard {
  /** By session, as it was told last. Not of those where nothing runs. */
  readonly #told = new Map<string, string>();

  constructor(
    private readonly sessions: { all: () => Watched[]; find: (id: string) => Watched | undefined },
    private readonly tell: (running: Running) => void,
  ) {}

  /** For a page that has just come. While there was none, nothing was told. */
  all(): Running[] {
    this.#told.clear();
    return this.sessions.all().flatMap((one) => {
      const running = this.#of(one);
      if (!running) return [];
      this.#told.set(running.sessionId, JSON.stringify(running));
      return [running];
    });
  }

  /** Something may have changed there. Of what is in no list, as a draft, nothing is told. */
  look(sessionId: string): void {
    const one = this.sessions.find(sessionId);
    const running = one && this.#of(one);
    const now = running && JSON.stringify(running);
    if (this.#told.get(sessionId) === now) return;
    if (now === undefined) this.#told.delete(sessionId);
    else this.#told.set(sessionId, now);
    this.tell(running ?? { sessionId, tasks: [], tabs: [] });
  }

  /** The pages hear by themselves that it is gone. */
  forget(sessionId: string): void {
    this.#told.delete(sessionId);
  }

  #of({ draft, session, state }: Watched): Running | undefined {
    if (draft) return undefined;
    const tasks = state.tasks.map(withoutAgents);
    const tabs = state.bench.tabs.filter(canRun).map(withoutIcon);
    return tasks.length + tabs.length > 0 ? { sessionId: session.id, tasks, tabs } : undefined;
  }
}
