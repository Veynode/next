import type { PushAddress } from "@veynode/protocol";
import { rmSync } from "node:fs";
import { join } from "node:path";

import { readJson, replaceFile } from "./json-file";

/** `device`: the one of the account that it is on. Without one it is a browser on this computer. */
export type PushBrowser = { push: PushAddress; done: boolean; device?: string | undefined };

/** Each has one address. More than this are old ones that nobody took back. */
const MOST = 50;

/**
 * The browsers that want to hear of the chats here while no page of theirs is open, in `push.json`, and whether the window
 * of this computer does, in `window-notices.json`.
 */
export class PushStore {
  readonly #file: string;
  #all: PushBrowser[];
  readonly #windowFile: string;
  #window: { done: boolean } | undefined;

  constructor(home: string) {
    this.#file = join(home, "push.json");
    this.#all = readJson<PushBrowser[]>(this.#file) ?? [];
    this.#windowFile = join(home, "window-notices.json");
    this.#window = readJson<{ done: boolean }>(this.#windowFile) ?? undefined;
  }

  /** What the window of `vn desktop` wants to hear, also while it is closed. Undefined: nothing. */
  get window(): { done: boolean } | undefined {
    return this.#window;
  }

  setWindow(wants: { done: boolean } | undefined): void {
    if (wants?.done === this.#window?.done) return;
    this.#window = wants;
    if (wants) replaceFile(this.#windowFile, JSON.stringify(wants));
    else rmSync(this.#windowFile, { force: true });
  }

  all(): PushBrowser[] {
    return this.#all;
  }

  /** What is not to be told anywhere. */
  get secrets(): string[] {
    return this.#all.flatMap(({ push }) => [push.privateKey, push.auth]);
  }

  set(browser: PushBrowser): void {
    const { endpoint } = browser.push;
    const known = this.#all.find(({ push }) => push.endpoint === endpoint);
    // A page says it with every connection.
    if (known && JSON.stringify(known) === JSON.stringify(browser)) return;
    this.#save([...this.#all.filter((one) => one !== known), browser].slice(-MOST));
  }

  /** Those that are not `stays` any more. */
  keep(stays: (browser: PushBrowser) => boolean): void {
    const left = this.#all.filter(stays);
    if (left.length < this.#all.length) this.#save(left);
  }

  #save(all: PushBrowser[]): void {
    replaceFile(this.#file, JSON.stringify(all));
    this.#all = all;
  }
}
