import { Known } from "./catch-up";
import type { History } from "./history";
import type { AgentSession } from "./session";

const LOOK_MS = 2000;
/** To read a long session again takes a while: of all time no more than one part in so many goes into it. */
const REST = 5;
/** So long after its last entry the agent of the chat itself may still write in the session. */
const OWN_MS = 10_000;
/** Whoever has it open in a terminal may well go on soon. */
const RECENT_MS = 10 * 60_000;

type Followed = {
  /** The session as it was read last. */
  changedAt: number | undefined;
  works: boolean;
  /** How it was when its agent was started to hear the rest. */
  heardFrom?: number;
  /** Not before then. */
  next: number;
  log: { known: Known; seq: number; at: number } | undefined;
};

/**
 * Brings into a chat what is said in it elsewhere, such as by its agent in a terminal. No agent tells of that: while
 * somebody looks at the chat, this looks whether its session has changed, and then reads it again.
 */
export class Following {
  readonly #history: Pick<History, "updates">;
  readonly #chats: () => AgentSession[];
  readonly #followed = new Map<string, Followed>();
  readonly #filling = new Map<string, Promise<void>>();
  #timer: Timer | undefined;
  #isClosed = false;

  constructor(history: Pick<History, "updates">, chats: () => AgentSession[]) {
    this.#history = history;
    this.#chats = chats;
    this.#wait();
  }

  close(): void {
    this.#isClosed = true;
    clearTimeout(this.#timer);
  }

  #wait(): void {
    if (this.#isClosed) return;
    this.#timer = setTimeout(async () => {
      const chats = this.#chats();
      const ids = new Set(chats.map(({ session }) => session.id));
      for (const id of this.#followed.keys()) if (!ids.has(id)) this.#followed.delete(id);
      await Promise.all(
        chats.map((chat) =>
          this.#look(chat).catch((error: unknown) =>
            console.warn(`What was said elsewhere in ${chat.session.id} cannot be read:`, error),
          ),
        ),
      );
      this.#wait();
    }, LOOK_MS);
    this.#timer.unref();
  }

  async #look(chat: AgentSession): Promise<void> {
    const { id, cwd } = chat.session;
    const which = chat.toFollow;
    if (!which || chat.isUnread) return;
    // Any other agent says with its list when a session has changed. Its own turns would look the same.
    const now = which.agent.elsewhere
      ? await which.agent.elsewhere(which.id, cwd)
      : chat.isSynced
        ? { changedAt: chat.session.updatedAt, isOpen: false, works: false }
        : undefined;
    if (!now) return chat.setElsewhere(false);
    let one = this.#followed.get(id);
    if (!one) {
      const { events } = chat;
      const lastAt = events.length > 0 ? events.timeOf(events.length - 1) : 0;
      const isOwn = !now.isOpen && now.changedAt < lastAt + OWN_MS;
      one = { changedAt: isOwn ? now.changedAt : undefined, works: events.isInTurn, next: 0, log: undefined };
      this.#followed.set(id, one);
    }
    const hasChanged = now.changedAt !== one.changedAt;
    // It says that it rests a moment before the last of it is written.
    const works = now.works || (one.works && hasChanged);
    // It comes by itself. To read it as well would be to have it twice.
    if (works && chat.hearsAll) return;
    if (works) chat.setElsewhere(true);
    if (hasChanged) {
      if (Date.now() < one.next) return;
      const began = Date.now();
      try {
        const history = chat.withoutSecrets(await this.#history.updates(which.agent.id, which.id, cwd));
        // The person may have sent something meanwhile.
        if (chat.toFollow?.id !== which.id) return;
        chat.catchUp(this.#knownOf(chat, one).missing(history, works || chat.events.isInTurn));
        one.changedAt = now.changedAt;
      } finally {
        one.next = Date.now() + (Date.now() - began) * REST;
      }
    }
    one.works = works;
    if (works) return;
    if (chat.toFollow && chat.events.isInTurn) chat.catchUp([{ type: "turn_end", stopReason: "end_turn" }]);
    chat.setElsewhere(false);
    // From now on nothing has to be looked for. Not in the middle of a turn, of which it would miss the beginning, and
    // once for each time: only a few agents stay when they have nothing to do.
    const isRecent = Date.now() - now.changedAt < RECENT_MS;
    if (isRecent && which.agent.isShared?.() && one.heardFrom !== now.changedAt) {
      one.heardFrom = now.changedAt;
      if (!chat.hearsAll) chat.prepare();
    }
  }

  /** Reads what was said in a chat that is only known by its title yet. */
  fill(chat: AgentSession): Promise<void> {
    const { id, cwd } = chat.session;
    const which = chat.toFollow;
    if (!chat.isUnread || !which) return Promise.resolve();
    const filling =
      this.#filling.get(id) ??
      (async () => {
        // Before: what comes meanwhile is found by the next look.
        const now = await which.agent.elsewhere?.(which.id, cwd);
        const history = chat.withoutSecrets(await this.#history.updates(which.agent.id, which.id, cwd));
        chat.fill(new Known().missing(history, now?.works ?? false));
      })().finally(() => this.#filling.delete(id));
    this.#filling.set(id, filling);
    return filling;
  }

  /** What its log has by now. Only what is new in it is read. */
  #knownOf({ events }: AgentSession, one: Followed): Known {
    const last = one.log;
    const i = last ? events.indexOf(last.seq) : 0;
    // It may have been cut since, and gone on.
    const goesOn = last && i < events.length && events.seqOf(i) === last.seq && events.timeOf(i) === last.at;
    const known = goesOn ? last.known : new Known();
    for (const entry of events.entries(goesOn ? i + 1 : 0)) known.add(entry);
    one.log = events.length > 0 ? { known, seq: events.seq, at: events.timeOf(events.length - 1) } : undefined;
    return known;
  }
}
