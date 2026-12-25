import { type BenchTab, type MainTerminal, readOutput } from "@veynode/protocol";

import type { Bench } from "../bench";
import { plainText } from "./plain-text";
import type { Watching } from "./terminal";
import type { TerminalClient } from "./terminal-client";

const PREFIX = "terminal-";
const NAME = "Terminal";

/**
 * The terminal that a session is, in no tab. `first`: typed into it once its shell is there. `onReturn`: somebody has
 * pressed Return in it.
 */
type Main = {
  id: string;
  first: string | undefined;
  onChange: (now: MainTerminal) => void;
  onReturn: () => void;
};

/** A shell that has said nothing more for this long has its prompt there, and listens. */
const PROMPT_MS = 250;
/** How often a command that was started is asked whether it waits for a secret by now. */
const ASK_MS = 100;
/** How often it is asked whether a command is over, and how often in a row it has to be: a shell starts one at its prompt. */
const OVER_MS = 500;
const OVER_TIMES = 2;
/** So many of the last lines say what a secret is asked for. */
const LAST_LINES = 2;
const LONGEST_ASK = 500;
const RETURN = "\r";
/** A terminal takes no longer line, on a Mac. */
const LONGEST_LINE = 1000;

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
  /** What stood behind its prompt at first does not any more. */
  #mainReturned = false;
  /** The pages that show it. */
  readonly #mainShown = new Set<Watching>();
  /** What is typed into a terminal as soon as its shell is there, once. */
  readonly #first = new Map<string, string>();

  constructor(cwd: string, bench: Bench, client: TerminalClient, main?: Main) {
    this.#cwd = cwd;
    this.#bench = bench;
    this.#client = client;
    this.#main = main;
    if (main?.first !== undefined) this.#first.set(main.id, main.first);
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
    const title = nextTitle(NAME, taken);
    const id = PREFIX + crypto.randomUUID();
    if (command !== undefined) this.#first.set(id, command);
    return this.#bench.open({ id, kind: "terminal", title, ended: false }, instead);
  }

  /** Has the command of `add` started, and not only typed in, by the first page that shows its terminal. */
  run(tabId: string): void {
    if (!this.#bench.state.tabs.some(({ id }) => id === tabId)) throw new Error("This terminal is closed");
    const first = this.#first.get(tabId);
    if (first === undefined)
      throw new Error("The command is in the terminal already. If it has not run, press Return there");
    if (!first.endsWith("\r")) this.#first.set(tabId, `${first}\r`);
  }

  /**
   * Runs a command in the terminal that the session is, where it was typed in at first. It may still stand there. Where
   * something runs already, that goes on.
   */
  async runMain(command: string): Promise<void> {
    const { id } = this.#main!;
    const first = this.#first.get(id);
    if (first === undefined) {
      if ((await this.get(id).isAtPrompt()) === false) return;
      const [shown] = this.#mainShown;
      if (!shown) throw new Error("Nobody has this terminal open");
      shown.type(new TextEncoder().encode(this.#mainReturned ? command + RETURN : RETURN));
    } else if (!first.endsWith(RETURN)) this.#first.set(id, first + RETURN);
    this.#mainReturned = true;
  }

  /** Waits for a command that `run` started. False: it is not known when it is over, or `isWanted` says no. */
  async isOver(tabId: string, isWanted: () => boolean): Promise<boolean> {
    for (let times = 0; times < OVER_TIMES;) {
      await Bun.sleep(OVER_MS);
      if (!isWanted()) return false;
      if (this.#first.has(tabId)) continue;
      const isAtPrompt = await this.get(tabId).isAtPrompt();
      if (isAtPrompt === undefined) return false;
      times = isAtPrompt ? times + 1 : 0;
    }
    return isWanted();
  }

  /** One comes from another session, with its shell. What is not typed into it yet, is. */
  take(tab: Extract<BenchTab, { kind: "terminal" }>, from: Terminals): string {
    const { id } = tab;
    const first = from.#first.get(id);
    from.#first.delete(id);
    if (first !== undefined) this.#first.set(id, first);
    const others = this.#bench.all.flatMap((one) => (one.kind === "terminal" && one.id !== id ? [one.title] : []));
    const title = others.includes(tab.title) ? nextTitle(NAME, others) : tab.title;
    const cwd = tab.cwd ?? from.#cwd;
    return this.#bench.take({ ...tab, title, cwd: cwd === this.#cwd ? undefined : cwd });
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
      this.#client.get(tabId, tab.cwd ?? this.#cwd, (ended) => this.#mark(tabId, ended)),
    );
  }

  /** What a terminal printed. Undefined while nobody has looked at it, so there is no shell. */
  read(tabId: string): Promise<string | undefined> {
    return this.get(tabId).read();
  }

  /** What waits in a terminal for something it does not show: where it asked, and the last lines there. */
  async asks(tabId: string): Promise<{ askedAt: number; lines: string } | undefined> {
    const terminal = this.get(tabId);
    const askedAt = await terminal.asksAt();
    if (askedAt === undefined) return undefined;
    const { lines } = plainText((await terminal.read()) ?? "");
    return { askedAt, lines: lines.filter(Boolean).slice(-LAST_LINES).join("\n").slice(-LONGEST_ASK) };
  }

  /** Types a secret for what asked at that place, unless that does not wait for it any more. */
  async enter(tabId: string, secret: string, askedAt: number): Promise<void> {
    mustFit(secret);
    if (!(await this.get(tabId).enter(secret, askedAt))) throw new Error("The terminal does not wait for it any more");
  }

  /** Fails with the reason when a new terminal could not be given a secret. */
  async mustTakeSecrets(): Promise<void> {
    await this.#client.asksAt("");
  }

  /** Starts a command in a new tab, and types a secret as soon as that asks for one. The id of the tab. */
  async enterInto(command: string, secret: string, signal: AbortSignal): Promise<string> {
    mustFit(secret);
    const id = this.add(undefined, `${command}\r`);
    const terminal = this.get(id);
    const { watching, opened } = terminal.watch(0, { cols: 80, rows: 24 }, (output) =>
      watching.ack(readOutput(output).bytes.length),
    );
    try {
      await opened;
      while (!signal.aborted) {
        // What asks before the command is there is not the command.
        const askedAt = this.#first.has(id) ? undefined : await terminal.asksAt();
        if (askedAt !== undefined && (await terminal.enter(secret, askedAt))) return id;
        await Bun.sleep(ASK_MS);
      }
      throw new Error("The command did not ask for it, so it was not typed in");
    } finally {
      watching.leave();
      this.takeBack(id);
    }
  }

  #getMain({ id, onChange }: Main): ReturnType<TerminalClient["get"]> {
    return this.#typing(
      id,
      this.#client.get(id, this.#cwd, (ended) => {
        if (this.#mainEnded === ended) return;
        this.#mainEnded = ended;
        // The next shell has nothing behind its prompt.
        if (ended) this.#mainReturned = true;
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
        const isMain = id === this.#main?.id;
        if (isMain) this.#mainShown.add(watching);
        const leave = () => {
          // The next page that shows it does it then.
          clearTimeout(quiet);
          this.#mainShown.delete(watching);
          watching.leave();
        };
        const type = (bytes: Uint8Array) => {
          watching.type(bytes);
          if (!isMain || !bytes.includes(RETURN.charCodeAt(0))) return;
          this.#mainReturned = true;
          this.#main?.onReturn();
        };
        return { watching: { ...watching, type, leave }, opened };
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

function mustFit(secret: string): void {
  if (Buffer.byteLength(secret) > LONGEST_LINE) throw new Error("It is too long to be typed into a terminal");
}
