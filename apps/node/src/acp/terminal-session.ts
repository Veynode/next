import type { SessionRecord } from "../store/session-store";
import type { Around } from "./base-session";
import { QuietSession } from "./quiet-session";

/** A shell that has a line in the list, and a bench beside it. */
export class TerminalSession extends QuietSession {
  readonly #agents: Around["agents"];

  /** `first`: typed into it once its shell is there. */
  constructor(around: Around, record: SessionRecord, first?: string) {
    const { installs } = record.session;
    // The node stopped meanwhile, and nobody watched how it went on.
    if (installs?.runs) record.session = { ...record.session, installs: { ...installs, runs: undefined } };
    super(around, record, { id: `terminal-${record.session.id}`, first, onReturn: () => this.#follow() });
    this.#agents = around.agents;
  }

  /** Runs the line that installs the agent. */
  async install(line: string): Promise<void> {
    await this.terminals.runMain(line);
    this.#follow();
  }

  /** Something runs in a terminal that is there to install an agent. When it is over the agent may be there. */
  #follow(): void {
    const { installs } = this.session;
    if (!installs || installs.runs) return;
    this.setSession({ installs: { ...installs, runs: true } });
    void this.terminals
      .isOver(this.terminals.main!.id, () => !this.over)
      .catch(() => false)
      .then(() => {
        if (this.over) return;
        this.setSession({ installs: { ...installs, runs: undefined } });
        this.#agents.lookAgain();
      });
  }
}
