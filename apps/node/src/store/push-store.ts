import type { PushAddress } from "@veynode/protocol";
import { join } from "node:path";

import { readJson, replaceFile } from "./json-file";

/** `device`: the one of the account that it is on. Without one it is a browser on this computer. */
export type PushBrowser = { push: PushAddress; done: boolean; device?: string | undefined };

/** Each has one address. More than this are old ones that nobody took back. */
const MOST = 50;

/** The browsers that want to hear of the chats here while no page of theirs is open, in `push.json`. */
export class PushStore {
  readonly #file: string;
  #all: PushBrowser[];

  constructor(home: string) {
    this.#file = join(home, "push.json");
    this.#all = readJson<PushBrowser[]>(this.#file) ?? [];
  }

  all(): PushBrowser[] {
    return this.#all;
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
