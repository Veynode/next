import { createIdentity, type Identity } from "@veynode/crypto";
import { join } from "node:path";

import { readJson, replaceFile } from "./json-file";

export type KnownComputer = {
  /** Its public key. */
  id: string;
  name: string;
  /** Where to reach it. Empty for one that comes to us. */
  addresses: string[];
};
/** A browser that may control this computer from anywhere. `id`: its public key. */
export type KnownBrowser = { id: string; name: string };
type Saved = { identity?: Identity; computers: KnownComputer[]; browsers?: KnownBrowser[] };

/**
 * This computer's keys, and the computers and browsers it knows, in `computers.json`. Whoever has the keys can do on those
 * computers what this one may, so only the person's account reads the file.
 */
export class ComputerStore {
  readonly #file: string;
  #saved: Saved;
  #identity: Promise<Identity> | undefined;

  constructor(home: string) {
    this.#file = join(home, "computers.json");
    this.#saved = readJson<Saved>(this.#file) ?? { computers: [] };
  }

  /** Made when it is needed first. */
  identity(): Promise<Identity> {
    return (this.#identity ??= this.#saved.identity
      ? Promise.resolve(this.#saved.identity)
      : createIdentity().then((identity) => {
          this.#save({ ...this.#saved, identity });
          return identity;
        }));
  }

  all(): KnownComputer[] {
    return this.#saved.computers;
  }

  get(id: string): KnownComputer | undefined {
    return this.#saved.computers.find((computer) => computer.id === id);
  }

  set(computer: KnownComputer): void {
    const { computers } = this.#saved;
    this.#save({
      ...this.#saved,
      computers: this.get(computer.id)
        ? computers.map((one) => (one.id === computer.id ? computer : one))
        : [...computers, computer],
    });
  }

  remove(id: string): void {
    this.#save({ ...this.#saved, computers: this.#saved.computers.filter((computer) => computer.id !== id) });
  }

  browsers(): KnownBrowser[] {
    return this.#saved.browsers ?? [];
  }

  setBrowsers(browsers: KnownBrowser[]): void {
    this.#save({ ...this.#saved, browsers });
  }

  #save(saved: Saved): void {
    replaceFile(this.#file, JSON.stringify(saved));
    this.#saved = saved;
  }
}
