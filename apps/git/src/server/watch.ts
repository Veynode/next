import type { GitStatus } from "../git";
import { type FSWatcher, watch } from "node:fs";
import { sep } from "node:path";

import type { Repository } from "./repository";

/** A build writes many files: they are looked at together. */
const SETTLE_MS = 300;
/** While more is written all the time, it is looked at this often. */
const BETWEEN_MS = 1000;
/** Between two looks, at least this many times what one takes. */
const REST = 4;
/** Where folders cannot be watched as a whole. */
const POLL_MS = 3000;
/** With more names than this it is looked at once, and not first whether Git ignores them all. */
const MOST_NAMES = 20_000;

/**
 * What Git writes for itself. What a command changed shows in the other files of `.git`, but for the stashes: all but
 * the last of them are only in a log. Outside of it, a `.lock` is a file like any other, such as Cargo's.
 */
const isNoise = (name: string) => /(^|\/)\.git\/((.*\/)?(objects|logs)\/(?!refs\/stash$)|.*\.lock$)/.test(name);

/** Looks at a repository again whenever something in it changes. */
export class RepositoryWatch {
  readonly #repository: Repository;
  readonly #say: (status: GitStatus) => void;
  readonly #pollMs: number;
  #watchers: FSWatcher[] = [];
  #poll: Timer | undefined;
  #timer: Timer | undefined;
  #looking: Promise<GitStatus> | undefined;
  #took = 0;
  #lookedAt = -Infinity;
  #last = "";
  /** What has changed since the last look. Undefined: it has to be looked, whatever it was. */
  #names: Set<string> | undefined = new Set();
  #over = false;

  constructor(repository: Repository, say: (status: GitStatus) => void, pollMs = POLL_MS) {
    this.#repository = repository;
    this.#say = say;
    this.#pollMs = pollMs;
    try {
      // Linux needs a watch for every single folder, those of node_modules too.
      if (process.platform === "linux") throw new Error("not as a whole");
      for (const folder of repository.folders) {
        const watcher = watch(folder, { recursive: true }, (_, name) => {
          // The others are Git's own folders, elsewhere.
          const said = name?.replaceAll(sep, "/");
          const path = folder === repository.folders[0] ? said : `.git/${said}`;
          if (!said || !isNoise(path ?? "")) this.#soon(said && path);
        });
        watcher.on("error", () => this.#startPolling());
        this.#watchers.push(watcher);
      }
    } catch {
      this.#startPolling();
    }
  }

  /** How it is now. Whoever listens hears it too, when it is something new. */
  async look(): Promise<GitStatus> {
    // One that is under way may have missed the last change.
    await this.#looking?.catch(() => undefined);
    const from = performance.now();
    this.#lookedAt = from;
    this.#looking ??= this.#repository.status().finally(() => {
      this.#looking = undefined;
      this.#took = performance.now() - from;
    });
    const status = await this.#looking;
    const now = JSON.stringify(status);
    if (now !== this.#last && !this.#over) {
      this.#last = now;
      this.#say(status);
    }
    return status;
  }

  /** A log, a build or an install may write all the time where Git does not look. */
  async #lookIfSeen(): Promise<void> {
    const names = this.#names;
    this.#names = new Set();
    this.#lookedAt = performance.now();
    if (names && (await this.#repository.ignores([...names]))) return;
    if (!this.#over) await this.look();
  }

  stop(): void {
    this.#over = true;
    clearTimeout(this.#timer);
    clearInterval(this.#poll);
    for (const watcher of this.#watchers.splice(0)) watcher.close();
  }

  /** `name`: what has changed, if it is known. */
  #soon(name?: string): void {
    if (this.#over) return;
    if (!name || name.startsWith(".git/") || this.#names?.size === MOST_NAMES) this.#names = undefined;
    else this.#names?.add(name);
    this.#timer ??= setTimeout(
      () => {
        this.#timer = undefined;
        // In the middle of a command it may fail. What the command does last brings another look.
        this.#lookIfSeen().catch(() => undefined);
      },
      Math.max(SETTLE_MS, this.#took * REST, this.#lookedAt + BETWEEN_MS - performance.now()),
    );
  }

  #startPolling(): void {
    for (const watcher of this.#watchers.splice(0)) watcher.close();
    if (!this.#over) this.#poll ??= setInterval(() => this.#soon(), this.#pollMs);
  }
}
