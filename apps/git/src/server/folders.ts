import { type Changes, NO_GIT, NO_REPOSITORY, type Where } from "../git";
import { existsSync } from "node:fs";

import { Repository } from "./repository";
import { RepositoryWatch } from "./watch";

/** How long a question for news waits for some. */
const WAIT_MS = 25_000;
/** Nobody has asked for this long: the folder is not watched any more. */
const IDLE_MS = 60_000;
/** A folder without a repository is looked at again: the agent may make one of it. */
const FIND_MS = 2000;

const NONE: Changes = { state: "none", status: null };
const WITHOUT_GIT: Changes = { state: "without", status: null, hasGit: false };
/** What there is to say where no repository is found. Git may be installed at any time. */
const nothing = () => (Bun.which("git") ? NONE : WITHOUT_GIT);
const sayNothing = () => new Error(nothing().hasGit === false ? NO_GIT : NO_REPOSITORY);

type Followed = {
  repository: Repository;
  watch: RepositoryWatch;
  now: Changes | undefined;
  waiting: Set<() => void>;
  idle: Timer | undefined;
  /** How many changes are being made in it, which may take longer than anybody asks for news. */
  working: number;
};

/** The repositories somebody looks at, by folder. */
export class Folders {
  readonly #followed = new Map<string, Followed>();
  readonly #waitMs: number;
  readonly #pollMs: number | undefined;

  constructor(waitMs = WAIT_MS, pollMs?: number) {
    this.#waitMs = waitMs;
    this.#pollMs = pollMs;
  }

  /** How the repository is. `known`: the state the asker has; the answer waits until there is another, or for a while. */
  async changes(where: Where, known?: string): Promise<Changes> {
    const until = Date.now() + this.#waitMs;
    for (;;) {
      let followed: Followed | undefined;
      try {
        followed = await this.#follow(where);
      } catch (error) {
        // Who saw a repository here has to hear that it went, with its folder.
        if (known === undefined || known === NONE.state || existsSync(where.folder)) throw error;
        return NONE;
      }
      if (!followed) {
        if (known !== nothing().state || Date.now() >= until) return nothing();
        await Bun.sleep(Math.min(FIND_MS, until - Date.now()));
        continue;
      }
      this.#rest(where, followed);
      try {
        // One who knows nothing yet gets it as it is now, not as it was at the last change that was heard.
        if (known === undefined || !followed.now) await followed.watch.look();
      } catch (error) {
        this.#leave(where);
        // It may have gone, folder and all, or only its `.git`.
        if (await find(where)) throw error;
        continue;
      }
      if (followed.now?.state === known) {
        await this.#news(followed, until - Date.now());
        // A watch may miss something, above all while it starts.
        if (followed.now?.state === known) await followed.watch.look().catch(() => undefined);
      }
      // Without one its watch was ended meanwhile.
      if (followed.now) return followed.now;
    }
  }

  /** Does something in a repository, and says how it is after that. */
  async use(where: Where, work: (repository: Repository) => Promise<unknown>): Promise<Changes> {
    const followed = await this.#follow(where);
    if (!followed) throw sayNothing();
    followed.working++;
    clearTimeout(followed.idle);
    try {
      await work(followed.repository);
      await followed.watch.look();
      return followed.now!;
    } catch (error) {
      // Part of it may be done.
      await followed.watch.look().catch(() => undefined);
      throw error;
    } finally {
      followed.working--;
      this.#rest(where, followed);
    }
  }

  /** For a question that changes nothing. */
  async repository(where: Where): Promise<Repository> {
    const repository = this.#followed.get(keyOf(where))?.repository ?? (await find(where));
    if (!repository) throw sayNothing();
    return repository;
  }

  /** Nothing is being changed any more. */
  async settled(): Promise<void> {
    await Promise.all([...this.#followed.values()].map(({ repository }) => repository.settled));
  }

  close(): void {
    for (const { watch, idle } of this.#followed.values()) {
      clearTimeout(idle);
      watch.stop();
    }
    this.#followed.clear();
  }

  async #follow(where: Where): Promise<Followed | undefined> {
    const key = keyOf(where);
    if (this.#followed.get(key)?.working) return this.#followed.get(key);
    // Also for one that is known: it may have gone, or there is another one now, further down.
    const repository = await find(where).catch((error) => {
      this.#leave(where);
      throw error;
    });
    const known = this.#followed.get(key);
    if (known && (known.working || (repository && isSame(known.repository, repository)))) return known;
    this.#leave(where);
    if (!repository) return undefined;
    const watch = new RepositoryWatch(
      repository,
      (status) => {
        followed.now = { state: Bun.hash(JSON.stringify(status)).toString(36), status };
        for (const tell of followed.waiting) tell();
      },
      this.#pollMs,
    );
    const followed: Followed = { repository, watch, now: undefined, waiting: new Set(), idle: undefined, working: 0 };
    this.#followed.set(key, followed);
    return followed;
  }

  #news({ waiting }: Followed, ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        waiting.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      waiting.add(done);
    });
  }

  #rest(where: Where, followed: Followed): void {
    clearTimeout(followed.idle);
    // One that was left meanwhile must not end the one that came after it.
    if (followed.working > 0 || this.#followed.get(keyOf(where)) !== followed) return;
    followed.idle = setTimeout(() => this.#leave(where), IDLE_MS + this.#waitMs);
  }

  #leave(where: Where): void {
    const followed = this.#followed.get(keyOf(where));
    if (!followed) return;
    clearTimeout(followed.idle);
    followed.watch.stop();
    this.#followed.delete(keyOf(where));
    // They ask again, and hear what is there now.
    for (const tell of followed.waiting) tell();
  }
}

const keyOf = ({ folder, alone }: Where) => `${alone ? "alone" : "in"} ${folder}`;
const isSame = (a: Repository, b: Repository) => a.folders.join("\0") === b.folders.join("\0");
const find = ({ folder, alone }: Where) => Repository.of(folder, alone);
