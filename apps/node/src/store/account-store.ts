import { rmSync } from "node:fs";
import { join } from "node:path";

import { readJson, replaceFile } from "./json-file";

/** `service`: where the token is good, and the only place it is sent to. */
type SignedIn = { service: string; token: string };

/** With which token this computer is signed in to the person's account, in `account.json`. Only their user reads it. */
export class AccountStore {
  readonly #file: string;
  readonly service: string;
  #token: string | undefined;

  constructor(home: string, service: string) {
    this.service = service;
    this.#file = join(home, "account.json");
    const saved = readJson<SignedIn>(this.#file);
    if (saved?.service === service) this.#token = saved.token;
  }

  get token(): string | undefined {
    return this.#token;
  }

  set(token: string | undefined): void {
    this.#token = token;
    if (token === undefined) return rmSync(this.#file, { force: true });
    replaceFile(this.#file, JSON.stringify({ service: this.service, token } satisfies SignedIn));
  }
}
