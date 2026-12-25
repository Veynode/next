import type { Notice, Session } from "@veynode/protocol";

/** A turn may end and the next one begin at once, or a question be answered by a rule. */
const SETTLE_MS = 2000;
/** So long after a page last said that the person uses it, they have walked away. Pages say it more often than that. */
const ATTENDS_MS = 60_000;
/** A chat that is shown for less is not looked at: a finger that scrolls the list opens those under it, too. */
const GLANCE_MS = 1000;
/** Who was at a page for this long after an agent was done has seen it in the list there. */
const OLD_MS = 10 * 60_000;

/** A page that is connected. */
export type Attending = {
  /** The sessions that it shows, and since when. */
  open: ReadonlyMap<string, number>;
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
  /** The person has yet to look at what came of it, or has now. */
  mark: (sessionId: string, unseen: boolean) => void;
};

const askedBy = ({ asking, takeover }: Session) => asking?.requestId ?? takeover?.requestId;
/** The chat in whose page a session is. */
const pageOf = ({ id, parentSessionId }: Session) => parentSessionId ?? id;
/** Until when somebody is at that page, as far as it has said. */
const thereUntil = ({ attendedAt = -Infinity }: Attending) => attendedAt + ATTENDS_MS;

/**
 * Finds out what the person has to be told of: a question that waits for them, or an agent that is done. While they use
 * Veynode, on whatever device, it waits: they see it there. Once they have left, they hear what is still so. A chat
 * whose agent was done while they did not look at it is marked in the list, until they open it.
 */
export class Notices {
  readonly #told = new Map<string, Told>();
  readonly #waiting = new Map<string, Waiting>();
  /** When those were done of which it is not said yet whether the person looks at them. */
  readonly #ended = new Map<string, number>();
  #next: Timer | undefined;

  constructor(private readonly options: Options) {}

  /** A session is new, or its line in the list is another one. */
  hear(session: Session): void {
    // Whoever types in a terminal is there.
    if (session.agent === undefined) return;
    const { id, status, parentSessionId, archivedAt } = session;
    const before = this.#told.get(id);
    const now = toldOf(session);
    this.#told.set(id, now);
    const waits = this.#waiting.get(id);
    if (now.asked !== undefined) {
      if (now.asked !== before?.asked) this.#waiting.set(id, { at: Date.now(), asked: now.asked });
    } else if (waits?.asked !== undefined || status !== "idle") this.#waiting.delete(id);
    if (status !== "idle" || archivedAt !== undefined) this.#ended.delete(id);
    // A side chat is beside what the person does, and nobody waits for it elsewhere.
    if (before?.isBusy && status === "idle" && parentSessionId === undefined && !this.options.isNothing(session)) {
      this.#waiting.set(id, { at: Date.now() });
      // A run is in no list.
      if (!session.run) this.#ended.set(id, Date.now());
    }
    this.look();
  }

  forget(sessionId: string): void {
    this.#told.delete(sessionId);
    this.#waiting.delete(sessionId);
    this.#ended.delete(sessionId);
  }

  /** The person was at this page until now, and goes away from it, or only from that session. To be called before. */
  leave(page: Attending, sessionId?: string): void {
    const now = Date.now();
    if (thereUntil(page) <= now) return;
    for (const [id, since] of page.open)
      if ((sessionId ?? id) === id && since + GLANCE_MS <= now) this.#ended.delete(id);
  }

  /** Tells what is due. To be called whenever a page says something about the person, too. */
  look(): void {
    clearTimeout(this.#next);
    const now = Date.now();
    const pages = [...this.options.pages()];
    const left = Math.max(...pages.map(thereUntil), -Infinity);
    const isSeen =
      (session: Session, at: number) =>
      ({ open, attendedAt = -Infinity }: Attending) =>
        attendedAt > at && open.has(pageOf(session));
    let next = Infinity;
    for (const [id, { at, asked }] of this.#waiting) {
      const session = this.options.find(id);
      // A question that they saw and left is still one.
      if (!session || (asked === undefined && pages.some(isSeen(session, at)))) {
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
    const marks: [sessionId: string, unseen: boolean][] = [];
    for (const [id, at] of this.#ended) {
      const session = this.options.find(id);
      // The first moment at which it is more than a glance.
      const seen = session
        ? Math.min(...pages.filter(isSeen(session, at)).map(({ open }) => open.get(id)! + GLANCE_MS))
        : 0;
      if (seen > now) {
        // Who has it before them may only read.
        const there = Math.max(...pages.filter(({ open }) => open.has(id)).map(thereUntil), -Infinity);
        const until = seen < Infinity ? seen : there;
        if (until > now) {
          next = Math.min(next, until);
          continue;
        }
        marks.push([id, true]);
      }
      this.#ended.delete(id);
    }
    for (const page of pages) {
      if (thereUntil(page) <= now) continue;
      for (const [id, since] of page.open) {
        if (!this.options.find(id)?.unseen) continue;
        if (since + GLANCE_MS > now) next = Math.min(next, since + GLANCE_MS);
        else marks.push([id, false]);
      }
    }
    if (next < Infinity) this.#next = setTimeout(() => this.look(), next - now).unref();
    // Last: each has this look once more.
    for (const [id, unseen] of marks) this.options.mark(id, unseen);
  }

  stop(): void {
    clearTimeout(this.#next);
    this.#waiting.clear();
    this.#ended.clear();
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
