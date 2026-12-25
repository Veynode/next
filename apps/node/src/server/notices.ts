import type { Notice, Session } from "@veynode/protocol";

/** A turn may end and the next one begin at once, or a question be answered by a rule. */
const SETTLE_MS = 2000;
/** So long after a page last said that the person uses it, they have walked away. Pages say it more often than that. */
const ATTENDS_MS = 60_000;
/** Who was at a page for this long after an agent was done has seen it in the list there. */
const OLD_MS = 10 * 60_000;

/** A page that is connected. */
export type Attending = {
  /** The sessions that it shows. */
  open: Set<string>;
  /** When it last said that the person uses it. Undefined: they do not. */
  attendedAt?: number | undefined;
};

type Told = { isBusy: boolean; asked?: string | undefined };
/** `asked`: the question that waits. Without one the agent is done. */
type Waiting = { at: number; asked?: string | undefined };

type Options = {
  pages: () => Iterable<Attending>;
  find: (sessionId: string) => Session | undefined;
  /**
   * Whether its last turn is nothing to tell: the person themselves stopped it, its agent found nothing to say, or only
   * another agent waits for it.
   */
  isNothing: (session: Session) => boolean;
  tell: (notice: Notice, isDone: boolean) => void;
};

const askedBy = ({ asking, takeover }: Session) => asking?.requestId ?? takeover?.requestId;
/** The chat in whose page a session is. */
const pageOf = ({ id, parentSessionId }: Session) => parentSessionId ?? id;

/**
 * Finds out what the person has to be told of: a question that waits for them, or an agent that is done. While they use
 * Veynode, on whatever device, it waits: they see it there. Once they have left, they hear what is still so.
 */
export class Notices {
  readonly #told = new Map<string, Told>();
  readonly #waiting = new Map<string, Waiting>();
  #next: Timer | undefined;

  constructor(private readonly options: Options) {}

  /** A session is new, or its line in the list is another one. */
  hear(session: Session): void {
    // Whoever types in a terminal is there.
    if (session.agent === undefined) return;
    const { id, status, parentSessionId } = session;
    const before = this.#told.get(id);
    const now = toldOf(session);
    this.#told.set(id, now);
    const waits = this.#waiting.get(id);
    if (now.asked !== undefined) {
      if (now.asked !== before?.asked) this.#waiting.set(id, { at: Date.now(), asked: now.asked });
    } else if (waits?.asked !== undefined || status !== "idle") this.#waiting.delete(id);
    // A side chat is beside what the person does, and nobody waits for it elsewhere.
    if (before?.isBusy && status === "idle" && parentSessionId === undefined && !this.options.isNothing(session))
      this.#waiting.set(id, { at: Date.now() });
    this.look();
  }

  forget(sessionId: string): void {
    this.#told.delete(sessionId);
    this.#waiting.delete(sessionId);
  }

  /** Tells what is due. To be called whenever a page says something about the person, too. */
  look(): void {
    clearTimeout(this.#next);
    const now = Date.now();
    const pages = [...this.options.pages()];
    const left = Math.max(...pages.map(({ attendedAt = -Infinity }) => attendedAt), -Infinity) + ATTENDS_MS;
    let next = Infinity;
    for (const [id, { at, asked }] of this.#waiting) {
      const session = this.options.find(id);
      const isSeen = ({ open, attendedAt = -Infinity }: Attending) =>
        attendedAt > at && session !== undefined && open.has(pageOf(session));
      // A question that they saw and left is still one.
      if (!session || (asked === undefined && pages.some(isSeen))) {
        this.#waiting.delete(id);
        continue;
      }
      const due = Math.max(at + SETTLE_MS, left);
      if (due > now) {
        next = Math.min(next, due);
        continue;
      }
      this.#waiting.delete(id);
      if (asked !== undefined || now - at < OLD_MS) this.options.tell(noticeOf(session), asked === undefined);
    }
    if (next < Infinity) this.#next = setTimeout(() => this.look(), next - now).unref();
  }

  stop(): void {
    clearTimeout(this.#next);
    this.#waiting.clear();
  }
}

const toldOf = (session: Session): Told => ({ isBusy: session.status !== "idle", asked: askedBy(session) });

/** As much as a phone shows of it. A letter takes up to four bytes, and more than some 4000 no push service takes. */
const cut = (text: string, most: number) => {
  const letters = [...text];
  return letters.length > most ? `${letters.slice(0, most - 1).join("")}…` : text;
};

function noticeOf(session: Session): Notice {
  const { title, said, asking, takeover, run } = session;
  const asked = asking?.text ?? takeover?.task;
  return {
    sessionId: pageOf(session),
    title: cut(title || "New chat", 100),
    body: cut(asked === undefined ? said || "Done" : `Waits for you: ${asked}`, 300),
    ...(run && { task: run.task }),
    // Not when something else is asked first, which stands in the chat.
    ...(takeover && (asking?.requestId ?? takeover.requestId) === takeover.requestId && { take: takeover.requestId }),
  };
}
