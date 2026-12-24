import type { LaterPrompt } from "@veynode/protocol";

import type { KeptLater } from "../store/session-store";

type GoOn = KeptLater["goOn"];

/** A timer stands still while the computer sleeps, so none is as long as the whole wait. */
const LOOK_MS = 60_000;
/** The clocks of two computers are never quite the same: the limit is over a little later here. */
const GRACE_MS = 30_000;
/** The agent says a time that is over already: it does not know when. */
const AGAIN_MS = 5 * 60_000;
/** Whoever leaves work for the night finds it done. For what is further away the computer may sleep, and does it then. */
const SOON_MS = 6 * 60 * 60_000;
/** Limit after limit, it is not to use up a whole week. */
const MOST_TIMES = 3;

type Events = {
  /** Something else waits now, or for another time. */
  onChange: () => void;
  /** Time went by: it may be soon now. */
  onWait: () => void;
  /** To be sent now. They are let go of after that: rather kept twice than lost. */
  onPrompts: (due: LaterPrompt[]) => void;
  onGoOn: () => void;
};

/**
 * What a session does at a time the person chose: it sends what they wrote, and it goes on after a limit. What was missed,
 * as the computer slept or the node was off, is done once it is back.
 */
export class Later {
  #prompts: LaterPrompt[];
  #goOn: GoOn;
  #timer: Timer | undefined;
  #isClosed = false;
  readonly #events: Events;

  constructor({ prompts, goOn }: KeptLater, events: Events) {
    this.#prompts = prompts;
    // The node stopped while it went on.
    this.#goOn = goOn?.at === undefined ? undefined : goOn;
    this.#events = events;
    // Not at once: whoever makes this is not done yet.
    this.#wait();
  }

  get kept(): KeptLater {
    return { prompts: this.#prompts, ...(this.#goOn && { goOn: this.#goOn }) };
  }

  /** The next first. */
  get prompts(): LaterPrompt[] {
    return this.#prompts;
  }

  get goesOnAt(): number | null {
    return this.#goOn?.at ?? null;
  }

  /** Whether something is to be done before long, so that the computer should not fall asleep. */
  get isSoon(): boolean {
    return this.isWithin(SOON_MS);
  }

  /** Whether something is to be done within so many ms. */
  isWithin(ms: number): boolean {
    const next = this.#next();
    return next !== undefined && next - Date.now() <= ms;
  }

  add(prompt: LaterPrompt): void {
    this.#change(
      [...this.#prompts, prompt].toSorted((a, b) => a.at - b.at),
      this.#goOn,
    );
  }

  take(id: string): LaterPrompt | undefined {
    const prompt = this.#prompts.find((one) => one.id === id);
    if (prompt)
      this.#change(
        this.#prompts.filter((one) => one !== prompt),
        this.#goOn,
      );
    return prompt;
  }

  /** The person wants it to go on when the limit is over. */
  goOnAfter(resetsAt: number): void {
    this.#goOnAt(resetsAt, MOST_TIMES);
  }

  /** It reached a limit again: if it went on by itself, it does so once more. */
  limited(resetsAt: number | undefined): void {
    if (!this.#goOn) return;
    if (resetsAt === undefined || this.#goOn.left === 0) return this.stay();
    this.#goOnAt(resetsAt, this.#goOn.left);
  }

  /** It does not go on by itself any more: it is done, or the person said something else. */
  stay(): void {
    if (this.#goOn) this.#change(this.#prompts, undefined);
  }

  /** The session is gone, or the node stops: then it is all there next time. */
  close(): void {
    this.#isClosed = true;
    clearTimeout(this.#timer);
  }

  #goOnAt(resetsAt: number, left: number): void {
    const now = Date.now();
    this.#change(this.#prompts, { at: resetsAt > now ? resetsAt : now + AGAIN_MS, left });
  }

  #change(prompts: LaterPrompt[], goOn: GoOn): void {
    this.#prompts = prompts;
    this.#goOn = goOn;
    this.#wait();
    this.#events.onChange();
  }

  /** What is written for a time before the limit is over waits as well: it would only fail. */
  #next(): number | undefined {
    const { at } = this.#goOn ?? {};
    return at === undefined ? this.#prompts[0]?.at : at + GRACE_MS;
  }

  #wait(): void {
    clearTimeout(this.#timer);
    const next = this.#next();
    if (next === undefined || this.#isClosed) return;
    this.#timer = setTimeout(() => this.#look(), Math.min(Math.max(next - Date.now(), 0), LOOK_MS));
    this.#timer.unref();
  }

  #look(): void {
    const now = Date.now();
    const next = this.#next();
    if (next === undefined || next > now) {
      this.#wait();
      return this.#events.onWait();
    }
    if (this.#goOn?.at !== undefined) {
      this.#change(this.#prompts, { left: this.#goOn.left - 1 });
      return this.#events.onGoOn();
    }
    const due = this.#prompts.filter(({ at }) => at <= now);
    this.#events.onPrompts(due);
    this.#change(
      this.#prompts.filter((one) => !due.includes(one)),
      this.#goOn,
    );
  }
}
