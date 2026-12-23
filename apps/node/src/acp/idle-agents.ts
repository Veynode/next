/** So many agents with nothing to do stay ready. Each of them, with its adapter, takes some 150 MB. */
const MOST = 3;

/** The agents of all sessions that run and have nothing to do. When there are too many, the one idle longest ends. */
export class IdleAgents {
  readonly #rest = new Map<string, () => void>();

  /** `rest` ends the agent. The next prompt starts it again. */
  add(sessionId: string, rest: () => void): void {
    this.remove(sessionId);
    this.#rest.set(sessionId, rest);
    const [first] = this.#rest;
    if (!first || this.#rest.size <= MOST) return;
    this.remove(first[0]);
    first[1]();
  }

  /** It works again, or has ended. */
  remove(sessionId: string): void {
    this.#rest.delete(sessionId);
  }
}
