import { NO_SIGN_IN, type SignInPage } from "@veynode/protocol";

type OnPage = (page: SignInPage) => void;
/** `takes`: is given what the person writes, for the agent. */
type Work = (told: {
  onPage: OnPage;
  takes: (give: (code: string) => void) => void;
  signal: AbortSignal;
}) => Promise<void>;
type Going = {
  how: string;
  /** The names that the pages gave their request for it. */
  attempts: Set<string>;
  over: Promise<void>;
  stop: () => void;
  hears: OnPage;
  page?: SignInPage;
  give?: (code: string) => void;
};

/**
 * The sign-ins the person is at in a browser, one for each agent. They go on when the connection that asked is lost: a
 * phone cuts it as soon as the person is on the page.
 */
export class GoingSignIns {
  readonly #going = new Map<string, Going>();
  /** How the last one to each agent ended, for a page that was not there then. */
  readonly #ended = new Map<string, Pick<Going, "attempts" | "over">>();

  /**
   * `how`: one that is there and goes the same way is gone on with, as a phone may have dropped the whole app meanwhile,
   * and the code the person brings is for that one. Another ends.
   */
  async run(id: string, how: string, attempt: string, onPage: OnPage, work: Work): Promise<void> {
    const there = this.#going.get(id);
    if (there?.how === how) {
      there.attempts.add(attempt);
      return await this.join(id, attempt, onPage);
    }
    this.stop(id);
    const stop = new AbortController();
    const { promise: over, resolve, reject } = Promise.withResolvers<void>();
    const going: Going = { how, attempts: new Set([attempt]), over, stop: () => stop.abort(), hears: onPage };
    this.#going.set(id, going);
    this.#ended.delete(id);
    const told = (page: SignInPage) => {
      going.page = page;
      going.hears(page);
    };
    const done = work({ onPage: told, takes: (give) => void (going.give = give), signal: stop.signal });
    done.then(resolve, reject);
    try {
      await over;
    } finally {
      if (this.#going.get(id) === going) {
        this.#going.delete(id);
        this.#ended.set(id, going);
      }
    }
  }

  /**
   * Goes on with the one that this attempt began, and hears its page again. One that is over ends as it did: whether
   * somebody is signed in would not say it, as that may be the account from before.
   */
  async join(id: string, attempt: string, onPage: OnPage): Promise<void> {
    const going = this.#going.get(id);
    if (!going?.attempts.has(attempt)) {
      const ended = this.#ended.get(id);
      if (!ended?.attempts.has(attempt)) throw new Error(NO_SIGN_IN);
      return await ended.over;
    }
    going.hears = onPage;
    if (going.page) onPage(going.page);
    await going.over;
  }

  /** The code that the page gave the person for the agent. */
  give(id: string, code: string): void {
    const give = this.#going.get(id)?.give;
    if (!give) throw new Error(NO_SIGN_IN);
    give(code);
  }

  get isGoing(): boolean {
    return this.#going.size > 0;
  }

  stop(id: string): void {
    this.#going.get(id)?.stop();
    // The next one begins anew, also when this one takes a while to end.
    this.#going.delete(id);
  }

  close(): void {
    for (const { stop } of this.#going.values()) stop();
  }
}
