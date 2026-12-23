import { type MainTerminal, readOutput } from "@veynode/protocol";

import type { Bench } from "../bench";
import type { TerminalClient } from "./terminal-client";

const PREFIX = "terminal-";

/** The terminal that a session is, in no tab. `first`: typed into it once its shell is there. */
type Main = { id: string; first: string | undefined; onChange: (now: MainTerminal) => void };

/** A shell that has said nothing more for this long has its prompt there, and listens. */
const PROMPT_MS = 250;

/** The name, or with the first number that makes it one of its own. */
export function nextTitle(name: string, taken: string[]): string {
  let title = name;
  for (let nth = 2; taken.includes(title); nth++) title = `${name} ${nth}`;
  return title;
}

/** A session's terminals, by their tabs in the bench, and the one it is itself. */
export class Terminals {
  readonly #cwd: string;
  readonly #bench: Bench;
  readonly #client: TerminalClient;
  readonly #main: Main | undefined;
  #mainEnded = false;
  /** What is typed into a terminal as soon as its shell is there, once. */
  readonly #first = new Map<string, string>();

  constructor(cwd: string, bench: Bench, client: TerminalClient, main?: Main) {
    this.#cwd = cwd;
    this.#bench = bench;
    this.#client = client;
    this.#main = main;
    if (main?.first !== undefined) this.#first.set(main.id, `${main.first}\r`);
  }

  get main(): MainTerminal | undefined {
    return this.#main && { id: this.#main.id, ended: this.#mainEnded };
  }

  /** Also those whose tab was closed and can come back. */
  get ids(): string[] {
    const inTabs = this.#bench.all.flatMap(({ id, kind }) => (kind === "terminal" ? [id] : []));
    return this.#main ? [this.#main.id, ...inTabs] : inTabs;
  }

  /** A new one, in a tab of its own. `command`: it stands behind the prompt, for the person to start. */
  add(instead?: string, command?: string): string {
    const taken = this.#bench.all.flatMap((tab) => (tab.kind === "terminal" ? [tab.title] : []));
    const title = nextTitle("Terminal", taken);
    const id = PREFIX + crypto.randomUUID();
    if (command !== undefined) this.#first.set(id, command);
    return this.#bench.open({ id, kind: "terminal", title, ended: false }, instead);
  }

  /** Takes a tab away again whose command nobody has seen. */
  takeBack(tabId: string): void {
    if (!this.#first.delete(tabId)) return;
    this.#bench.drop(tabId);
    // Its shell may be on its way.
    this.end(tabId);
  }

  get(tabId: string): ReturnType<TerminalClient["get"]> {
    if (this.#main?.id === tabId) return this.#getMain(this.#main);
    const tab = this.#bench.state.tabs.find(({ id }) => id === tabId);
    if (tab?.kind !== "terminal") throw new Error("This terminal is closed");
    return this.#typing(
      tabId,
      this.#client.get(tabId, this.#cwd, (ended) => this.#mark(tabId, ended)),
    );
  }

  /** What a terminal printed. Undefined while nobody has looked at it, so there is no shell. */
  read(tabId: string): Promise<string | undefined> {
    return this.get(tabId).read();
  }

  #getMain({ id, onChange }: Main): ReturnType<TerminalClient["get"]> {
    return this.#typing(
      id,
      this.#client.get(id, this.#cwd, (ended) => {
        if (this.#mainEnded === ended) return;
        this.#mainEnded = ended;
        onChange({ id, ended });
      }),
    );
  }

  /** The terminal, with what is typed into it first. */
  #typing(id: string, terminal: ReturnType<TerminalClient["get"]>): ReturnType<TerminalClient["get"]> {
    return {
      ...terminal,
      watch: (after, grid, send) => {
        let quiet: Timer | undefined;
        const { watching, opened } = terminal.watch(after, grid, (output) => {
          send(output);
          if (!this.#first.has(id) || readOutput(output).bytes.length === 0) return;
          clearTimeout(quiet);
          quiet = setTimeout(() => {
            const first = this.#first.get(id);
            if (first === undefined) return;
            watching.type(new TextEncoder().encode(first));
            this.#first.delete(id);
          }, PROMPT_MS);
        });
        const leave = () => {
          // The next page that shows it does it then.
          clearTimeout(quiet);
          watching.leave();
        };
        return { watching: { ...watching, leave }, opened };
      },
    };
  }

  /** The tab is gone for good, whatever was in it. */
  end(tabId: string): void {
    if (tabId.startsWith(PREFIX)) this.#client.end(tabId);
  }

  endAll(): void {
    for (const id of this.ids) this.end(id);
  }

  #mark(tabId: string, ended: boolean): void {
    if (!this.#bench.all.some((tab) => tab.id === tabId && tab.kind === "terminal" && tab.ended !== ended)) return;
    this.#bench.change(tabId, (tab) => (tab.kind === "terminal" ? { ...tab, ended } : tab));
  }
}
