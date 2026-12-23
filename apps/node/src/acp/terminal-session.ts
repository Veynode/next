import type { SessionState } from "@veynode/protocol";

import type { SessionRecord } from "../store/session-store";
import { type Around, BaseSession } from "./base-session";

/** A session without an agent: a shell that has a line in the list, and a bench beside it. */
export class TerminalSession extends BaseSession {
  /** `first`: typed into it once its shell is there. */
  constructor(around: Around, record: SessionRecord, first?: string) {
    super(around, record, { id: `terminal-${record.session.id}`, first });
  }

  get state(): SessionState {
    const { main } = this.terminals;
    return {
      ...this.record.state,
      starting: false,
      queue: [],
      tasks: [],
      notes: [],
      ...(main && { terminal: main }),
      bench: this.bench.state,
    };
  }

  /** There is no conversation to ask in, and no agent that could bring an App. */
  protected askForApp(): Promise<undefined> {
    return Promise.resolve(undefined);
  }
}
