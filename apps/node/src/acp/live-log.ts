import type { SessionEvent } from "@veynode/protocol";

import type { Log } from "./log";
import { outlineOf } from "./outline";

/**
 * A page draws what it is told at once, so this is also how often it draws: some fifteen times a second. At thirty a
 * phone has a third more to do, and nobody reads the difference.
 */
const GATHER_MS = 64;

/**
 * Tells pages what comes to the logs. An agent says a few letters at a time, and what its tools bring back can be a
 * whole file: what comes shortly after each other goes together, as `session/open` would have it.
 */
export class LiveLog {
  readonly #news = new Map<string, { events: SessionEvent[]; timer: Timer }>();

  /** `logOf`: all there is of a session, or undefined once that is gone. */
  constructor(
    private readonly send: (sessionId: string, entries: SessionEvent[]) => void,
    private readonly logOf: (sessionId: string) => Log | undefined,
  ) {}

  add(sessionId: string, event: SessionEvent): void {
    const news = this.#news.get(sessionId);
    if (news) news.events.push(event);
    else this.#news.set(sessionId, { events: [event], timer: setTimeout(() => this.flush(sessionId), GATHER_MS) });
    // The rest is waited for: a prompt, a question, the end.
    if (event.type !== "update") this.flush(sessionId);
  }

  /** Sends what there is. To be called before anything else is said of the session, or that comes too early. */
  flush(sessionId: string): void {
    const news = this.#news.get(sessionId);
    if (!news) return;
    this.forget(sessionId);
    const log = this.logOf(sessionId);
    if (log) this.send(sessionId, outlineOf(log, news.events));
  }

  forget(sessionId: string): void {
    clearTimeout(this.#news.get(sessionId)?.timer);
    this.#news.delete(sessionId);
  }
}
