import type { SessionRecord } from "../store/session-store";
import type { Around } from "./base-session";
import { QuietSession } from "./quiet-session";

/** A shell that has a line in the list, and a bench beside it. */
export class TerminalSession extends QuietSession {
  /** `first`: typed into it once its shell is there. */
  constructor(around: Around, record: SessionRecord, first?: string) {
    super(around, record, { id: `terminal-${record.session.id}`, first });
  }
}
