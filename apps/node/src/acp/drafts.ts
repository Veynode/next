import type { Params, Session } from "@veynode/protocol";

import type { Sessions } from "./sessions";

/** A phone that looks away for a moment loses its connection, and finds the agent it had started ahead. */
const KEEP_MS = 60_000;

/** A session whose first prompt is still being written. `params`: what the page would ask for to have the same. */
export type Draft = { id: string; params: Params<"session/create"> };

/** As pages put it: what was set last is the last. */
export function configured(draft: Draft, { configId, value }: Params<"session/configure">): Draft {
  const { [configId]: _, ...others } = draft.params.config;
  return { ...draft, params: { ...draft.params, config: { ...others, [configId]: value } } };
}

/** The drafts of pages that went. */
export class Drafts {
  readonly #left = new Map<string, { id: string; timer: Timer }>();

  constructor(private readonly sessions: Sessions) {}

  leave(draft: Draft | undefined): void {
    if (!draft || !this.sessions.isDraft(draft.id)) return;
    const key = JSON.stringify(draft.params);
    this.#drop(key);
    this.#left.set(key, { id: draft.id, timer: setTimeout(() => this.#drop(key), KEEP_MS) });
  }

  /** The same one for a page that is back. Nobody else gets it then. */
  take(params: Params<"session/create">): Session | undefined {
    const key = JSON.stringify(params);
    const left = this.#left.get(key);
    if (!left) return undefined;
    clearTimeout(left.timer);
    this.#left.delete(key);
    return this.sessions.isDraft(left.id) ? this.sessions.get(left.id).session : undefined;
  }

  /** Nobody else holds it. The one who asks has it from now on. */
  claim(id: string, held: string | undefined): boolean {
    if (!this.sessions.isDraft(id)) return false;
    const key = [...this.#left].find(([, left]) => left.id === id)?.[0];
    if (key === undefined) return id === held;
    clearTimeout(this.#left.get(key)?.timer);
    return this.#left.delete(key);
  }

  close(): void {
    for (const key of this.#left.keys()) this.#drop(key);
  }

  #drop(key: string): void {
    const left = this.#left.get(key);
    clearTimeout(left?.timer);
    this.#left.delete(key);
    this.sessions.dropDraft(left?.id);
  }
}
