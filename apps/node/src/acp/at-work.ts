import { type BenchTab, serverKey } from "@veynode/protocol";

import type { Bench } from "../bench";

const isSameSite = (one: string, other: string) =>
  URL.canParse(one) && URL.canParse(other) && new URL(one).origin === new URL(other).origin;

/**
 * What the agent uses now, for the person to watch: it has a tab beside the chat from then on, and pages bring that to
 * the front where it is in nobody's way. One that the person closes stays closed for the rest of the turn. They do not
 * add up: with the first one of a new turn, those from the turns before go.
 */
export class AtWork {
  readonly #bench: Bench;
  readonly #onChange: (tab: string | null) => void;
  #tab: string | null = null;
  /** In this turn. */
  readonly #used = new Set<string>();
  /** Those that are there because the agent used what is in them. */
  readonly #opened = new Set<string>();

  /** Those that the agent opened for web pages. */
  readonly #pages = new Set<string>();

  constructor(bench: Bench, onChange: (tab: string | null) => void) {
    this.#bench = bench;
    this.#onChange = onChange;
  }

  get tab(): string | null {
    return this.#tab;
  }

  uses(tab: BenchTab): void {
    const { id } = tab;
    const isThere = this.#bench.state.tabs.some((one) => one.id === id);
    if (!isThere && this.#used.has(id)) return;
    this.#used.add(id);
    if (!isThere) {
      this.#opened.add(id);
      this.#bench.open(tab);
    }
    if (this.#tab !== id) this.#onChange((this.#tab = id));
    const mine = this.#bench.state.tabs.filter((old) => old.id !== id && this.#opened.has(old.id));
    // The server has brought the same App anew: one is enough.
    const isSameApp = (old: BenchTab) =>
      old.kind === "app" && tab.kind === "app" && serverKey(old.server, old.of) === serverKey(tab.server, tab.of);
    for (const old of mine.filter(isSameApp)) {
      this.#opened.delete(old.id);
      this.#bench.drop(old.id);
    }
    const past = mine.filter((old) => !isSameApp(old) && !this.#used.has(old.id)).map((old) => old.id);
    for (const one of past) this.#opened.delete(one);
    // The person may still want one: these can be brought back.
    this.#bench.close(past);
  }

  /** The agent has opened a tab for a web page: the ones it opened for the same site in the turns before go. */
  opens({ id, url }: Extract<BenchTab, { kind: "web" }>): void {
    const isSame = (old: BenchTab) => old.kind === "web" && old.id !== id && isSameSite(old.url, url);
    const past = this.#bench.state.tabs.filter((old) => this.#pages.has(old.id) && !this.#used.has(old.id));
    this.#pages.add(id);
    this.#used.add(id);
    // The person may still want one: these can be brought back.
    this.#bench.close(past.filter(isSame).map((old) => old.id));
  }

  /** The turn is over. The tabs stay. */
  end(): void {
    this.#used.clear();
    if (this.#tab !== null) this.#onChange((this.#tab = null));
  }
}
