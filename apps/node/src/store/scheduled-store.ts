import type { ScheduledRun, ScheduledTask } from "@veynode/protocol";
import { join } from "node:path";

import { readJson, replaceFile } from "./json-file";

/** `text`: all that the agent said last. Pages ask for it. */
export type KeptRun = ScheduledRun & { text?: string | undefined };
export type KeptTask = Omit<ScheduledTask, "runs"> & { runs: KeptRun[] };

/** What agents do at set times, in `scheduled.json`. */
export class ScheduledStore {
  readonly #file: string;
  #tasks: KeptTask[];

  constructor(home: string) {
    this.#file = join(home, "scheduled.json");
    const kept = readJson<KeptTask[]>(this.#file);
    this.#tasks = Array.isArray(kept) ? kept : [];
  }

  all(): KeptTask[] {
    return this.#tasks;
  }

  /** What the disk does not take holds until the node ends: a task that ran must not run again at once. */
  set(tasks: KeptTask[]): void {
    this.#tasks = tasks;
    try {
      replaceFile(this.#file, JSON.stringify(tasks));
    } catch (error) {
      console.warn("The scheduled tasks cannot be written:", error);
    }
  }
}
