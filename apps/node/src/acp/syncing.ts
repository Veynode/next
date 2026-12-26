import { type FSWatcher, watch } from "node:fs";
import { tmpdir } from "node:os";
import { sep } from "node:path";

import { plainPath } from "../programs";
import type { AgentProgram } from "./agents";
import type { History } from "./history";
import type { Sessions } from "./sessions";

const LOOK_MS = 2000;
/** An agent whose sessions cannot be watched is asked this often. */
const ASK_MS = 4000;
/** To list thousands of sessions takes Claude Code half a second: of all time no more than one part in so many. */
const REST = 30;
/** One that did not answer is asked again after this. */
const FAILED_MS = 5 * 60_000;

/** One that is new is asked for sooner, but not again and again: some are never in the list. */
const NEW_REST = 3;
const MOST_TRIES = 5;
/** The files of the sessions have their ids in their names. */
const ID = /[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/g;

type Synced = {
  next: number;
  /** When it may be asked for a new one. */
  soonest: number;
  isWhole: boolean;
  isAsked: boolean;
  watcher: FSWatcher | undefined;
  /** The sessions that have changed since it was asked. */
  changed: Set<string>;
  hasNews: boolean;
  /** Those that it told, and how often it was asked for the others. */
  told: Set<string>;
  tries: Map<string, number>;
};

/** What programs leave there is no chat of the person's: tests above all. */
const PASSING = [tmpdir(), "/tmp", "/private/tmp", "/var/folders", "/private/var/folders"];

type Around = {
  history: Pick<History, "page">;
  sessions: Pick<Sessions, "sync" | "wentOn" | "dropSynced">;
  agents: () => AgentProgram[];
  /** The person wants it, and has a page open. */
  isWanted: () => boolean;
  /** Those used last before this are left out. */
  since: () => number;
  /** Folders whose sessions are left out. */
  passing?: string[] | undefined;
};

/**
 * Has every session of every agent of this computer among the chats, whoever began it, for as long as the person wants
 * that. Here only that they are there, their titles and when they were used: what was said is read once one is opened.
 */
export class Syncing {
  readonly #synced = new Map<string, Synced>();
  readonly #around: Around;
  readonly #passing: string[];
  #timer: Timer | undefined;
  #isClosed = false;

  constructor(around: Around) {
    this.#around = around;
    this.#passing = (around.passing ?? PASSING).map((folder) => plainPath(folder));
    this.#wait();
  }

  close(): void {
    this.#isClosed = true;
    clearTimeout(this.#timer);
    this.#rest();
  }

  /** The person wants others than before. */
  again(): void {
    this.#rest();
  }

  #rest(): void {
    for (const { watcher } of this.#synced.values()) watcher?.close();
    this.#synced.clear();
  }

  #wait(): void {
    this.#timer = setTimeout(() => {
      if (this.#isClosed) return;
      if (this.#around.isWanted()) for (const agent of this.#around.agents()) void this.#look(agent);
      else this.#rest();
      this.#wait();
    }, LOOK_MS);
    this.#timer.unref();
  }

  async #look(agent: AgentProgram): Promise<void> {
    const one = this.#synced.get(agent.id) ?? this.#begin(agent);
    if (one.isAsked) return;
    const now = Date.now();
    if (one.isWhole && one.watcher) {
      const changed = [...one.changed];
      one.changed.clear();
      this.#around.sessions.wentOn(agent.id, changed);
      const fresh = changed.filter((id) => !one.told.has(id) && (one.tries.get(id) ?? 0) < MOST_TRIES);
      // Its file may be there before it is in the list.
      for (const id of fresh) one.changed.add(id);
      const isNew = fresh.length > 0 && now >= one.soonest;
      if (isNew) for (const id of fresh) one.tries.set(id, (one.tries.get(id) ?? 0) + 1);
      else if (!one.hasNews || now < one.next) return;
    } else if (now < one.next) return;
    one.isAsked = true;
    one.hasNews = false;
    let took = 0;
    try {
      let cursor: string | undefined;
      do {
        const began = Date.now();
        const { past, next } = await this.#around.history.page(agent.id, cursor);
        took = Date.now() - began;
        if (this.#isClosed || !this.#around.isWanted() || this.#synced.get(agent.id) !== one) return;
        const since = this.#around.since();
        const isOld = ({ updatedAt }: { updatedAt: number }) => updatedAt < since;
        // An old one is news once it goes on.
        for (const session of past) if (!isOld(session)) one.told.add(session.id);
        this.#around.sessions.sync(
          agent.id,
          past
            .filter((session) => !isOld(session))
            .filter(({ cwd }) => !this.#passing.some((folder) => `${cwd}${sep}`.startsWith(`${folder}${sep}`))),
        );
        cursor = next;
        // Those used last come first: after the first time that is enough.
      } while (cursor !== undefined && !one.isWhole);
      one.isWhole = true;
      one.next = Date.now() + Math.max(one.watcher ? LOOK_MS : ASK_MS, took * REST);
      one.soonest = Date.now() + took * NEW_REST;
    } catch (error) {
      console.warn(`The chats of ${agent.name} cannot be listed:`, error);
      one.next = one.soonest = Date.now() + FAILED_MS;
    } finally {
      one.isAsked = false;
    }
  }

  #begin({ id, keepsIn }: AgentProgram): Synced {
    // Some have become too old since the last time.
    this.#around.sessions.dropSynced(this.#around.since());
    const one: Synced = {
      ...{ next: 0, soonest: 0, isWhole: false, isAsked: false, hasNews: false, watcher: undefined },
      ...{ changed: new Set(), told: new Set(), tries: new Map() },
    };
    this.#synced.set(id, one);
    // On Linux each folder in there would have to be watched by itself.
    if (keepsIn && process.platform !== "linux")
      try {
        one.watcher = watch(keepsIn(), { recursive: true }, (_, path) => {
          one.hasNews = true;
          const id = path?.match(ID)?.at(-1);
          if (id) one.changed.add(id);
        });
        one.watcher.on("error", () => (one.watcher = undefined));
      } catch {
        // It has none yet.
      }
    return one;
  }
}
