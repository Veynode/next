import type { BenchTab, Params, TabSignIn } from "@veynode/protocol";

import type { Bench } from "../bench";
import type { McpServers } from "./servers";
import { BEGUN_MS } from "./sign-in";

/** Then the person has seen that it is done. */
const DONE_MS = 60_000;

type SigningTab = Extract<BenchTab, { kind: "web" }> & { signIn: TabSignIn };
const isSigning = (tab: BenchTab): tab is SigningTab => tab.kind === "web" && tab.signIn !== undefined;

type Around = {
  /** Whether something on this computer can show a page. */
  hasBrowser: () => boolean;
  /** This tab was taken away, so its page can go too. */
  onDropped: (tabId: string) => void;
};

/**
 * The sign-ins to MCP servers that the person does from another device. A service sends the browser back to an address
 * of this computer, so its page is in a browser here, in a tab of Global, where no agent is. Each server has one tab at
 * most, on whichever devices it was asked for.
 */
export class SignInTabs {
  readonly #servers: McpServers;
  readonly #bench: Bench;
  readonly #around: Around;
  readonly #opening = new Map<string, Promise<string | null>>();
  readonly #timers = new Map<string, Timer>();

  constructor(servers: McpServers, bench: Bench, around: Around) {
    this.#servers = servers;
    this.#bench = bench;
    this.#around = around;
    servers.onSignIn((name, step) => this.#end(name, step === "done" ? "done" : "over"));
  }

  /**
   * The tab to sign in to a server in: the one there is, while that goes on, with what the person has written in it.
   * Null: they have to give a client first. With one it begins anew.
   */
  open(params: Params<"server/sign_in_tab">): Promise<string | null> {
    const { name, client } = params;
    const before = this.#opening.get(name);
    if (before && !client) return before;
    const opening = Promise.resolve(before?.catch(() => null)).then(() => this.#open(params));
    this.#opening.set(name, opening);
    const over = () => void (this.#opening.get(name) === opening && this.#opening.delete(name));
    opening.then(over, over);
    return opening;
  }

  async #open(params: Params<"server/sign_in_tab">): Promise<string | null> {
    const { name, client } = params;
    const there = this.#bench.state.tabs.find((tab) => isSigning(tab) && tab.signIn.server === name && isGoing(tab));
    if (there && !client) return there.id;
    if (!this.#around.hasBrowser()) throw new Error("There is no browser on this computer yet");
    const url = await this.#servers.signIn(params);
    if (url === null) return null;
    for (const { id } of this.#of(name)) this.#drop(id);
    const id = `web-${crypto.randomUUID()}`;
    this.#bench.open({ id, kind: "web", url, signIn: { server: name, is: "going" } });
    this.#after(id, BEGUN_MS, () => this.#end(name, "over"));
    return id;
  }

  /** Whether the person is still at it in this tab, or in any. */
  isGoing(tabId?: string): boolean {
    return this.#bench.all.some((tab) => (tabId === undefined || tab.id === tabId) && isGoing(tab));
  }

  close(): void {
    for (const timer of this.#timers.values()) clearTimeout(timer);
    this.#timers.clear();
  }

  /** Also closed ones, which could come back. */
  #of(name: string): SigningTab[] {
    return this.#bench.all.filter(isSigning).filter(({ signIn }) => signIn.server === name);
  }

  #end(name: string, is: "done" | "over"): void {
    for (const { id, signIn } of this.#of(name)) {
      if (signIn.is === "done" || signIn.is === is) continue;
      // Its address may have in it what the service gave.
      this.#bench.change(id, () => ({ id, kind: "web", url: "", signIn: { server: name, is } }));
      if (is === "done") this.#after(id, DONE_MS, () => this.#drop(id));
      else this.#forget(id);
    }
  }

  #drop(id: string): void {
    this.#forget(id);
    this.#bench.drop(id);
    this.#around.onDropped(id);
  }

  #after(id: string, ms: number, does: () => void): void {
    this.#forget(id);
    this.#timers.set(id, setTimeout(does, ms).unref());
  }

  #forget(id: string): void {
    clearTimeout(this.#timers.get(id));
    this.#timers.delete(id);
  }
}

const isGoing = (tab: BenchTab): boolean => isSigning(tab) && tab.signIn.is === "going";
