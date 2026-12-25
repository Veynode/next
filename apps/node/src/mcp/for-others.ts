import type { Params, ScreenAnswer } from "@veynode/protocol";

import { type Computer, type Granted, STOPPED, USE } from "./computer";
import { computerTools, type Pictures } from "./computer-tools";
import type { Need } from "./consent";
import { runTool } from "./tool";

type Options<Line> = {
  computer: Computer;
  /** The person here has ended what the agent of that session does: its computer has to hear of it. */
  onStopped: (line: Line, sessionId: string) => void;
  /** Whether such an agent is at work here now. */
  onWork: (sessionId: string, atWork: boolean) => void;
};

/**
 * The apps of this computer for the agents of the person's other ones, by the rules and settings of this one. The person
 * is asked where the agent is, and what they allowed is known there: each call brings it along. `Line`: the connection
 * such a computer came by.
 */
export class ForOthers<Line> {
  readonly #options: Options<Line>;
  /** By session. */
  readonly #users = new Map<string, { line: Line; stopped: AbortController; pictured: Pictures }>();
  /**
   * Those that the person stopped here. The line their computer was told on may have been dead already: what the person
   * allowed before does not count any more, until it is known there.
   */
  readonly #stopped = new Set<string>();
  /** It is in the ids of what the person allows. So that ends with this process, in which alone a Stop is remembered. */
  readonly #run = crypto.randomUUID();

  constructor(options: Options<Line>) {
    this.#options = options;
  }

  async run(
    line: Line,
    { sessionId, at, pointer, tool, args, allowed, held }: Params<"computer_use/run">,
  ): Promise<ScreenAnswer> {
    const idOf = (id: string) => `${this.#run} ${id}`;
    if (this.#stopped.has(sessionId) && allowed.includes(idOf(USE))) return { stopped: true };
    this.#stopped.delete(sessionId);
    const { stopped, pictured } = this.#userOn(line, sessionId);
    const { signal } = stopped;
    this.#options.onWork(sessionId, true);
    const first: { need?: Need; held?: string; acted?: boolean } = {};
    const granted: Granted = {
      get: async (need) => {
        if (signal.aborted) throw new Error(STOPPED);
        if (allowed.includes(idOf(need.id))) return;
        first.need = { ...need, id: idOf(need.id) };
        throw new Error("The person is asked first");
      },
      has: () => !signal.aborted,
    };
    const onHeld = (why: string) => void (first.held = why);
    const onAct = () => void (first.acted = true);
    const user = { sessionId, at, pointer, granted, held, onHeld, onAct };
    const tools = computerTools(this.#options.computer, user, pictured);
    const { content, isError = false } = await runTool(tools, tool, args);
    if (isError && signal.aborted) return { stopped: true };
    // It is asked again after these, so not when something was done already.
    if (!first.acted && first.need) return { needs: first.need };
    if (!first.acted && first.held !== undefined) return { held: first.held };
    return { content: content.filter((part) => part.type === "text" || part.type === "image"), isError };
  }

  /** The turn there is over. `stopped`: the person ended it. */
  release({ sessionId, stopped }: Params<"computer_use/release">): void {
    if (stopped) {
      this.#stopped.delete(sessionId);
      this.#end(sessionId);
      return this.#options.computer.stop(sessionId);
    }
    if (!this.#users.has(sessionId)) return;
    this.#options.computer.release(sessionId);
    this.#options.onWork(sessionId, false);
  }

  /** The person here wants it to end. False: that session is not on another computer. */
  stop(sessionId: string): boolean {
    const user = this.#users.get(sessionId);
    if (!user) return false;
    this.#stopped.add(sessionId);
    this.#end(sessionId);
    this.#options.computer.stop(sessionId);
    this.#options.onStopped(user.line, sessionId);
    return true;
  }

  /** That computer is gone, and nobody there could stop its agents here any more. */
  left(line: Line): void {
    for (const [sessionId, user] of this.#users) if (user.line === line) this.#end(sessionId);
  }

  #userOn(line: Line, sessionId: string) {
    const known = this.#users.get(sessionId);
    if (known?.line === line) return known;
    // Its computer has connected anew, and the connection before has not ended yet.
    if (known) this.#end(sessionId);
    const user = { line, stopped: new AbortController(), pictured: new Map() };
    this.#users.set(sessionId, user);
    return user;
  }

  #end(sessionId: string): void {
    const user = this.#users.get(sessionId);
    if (!user) return;
    this.#users.delete(sessionId);
    user.stopped.abort();
    this.#options.computer.giveUp(sessionId);
    this.#options.onWork(sessionId, false);
  }
}
