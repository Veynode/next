import type { SignedIn } from "@veynode/link";
import { currentGateway } from "@veynode/protocol";
import { rmSync } from "node:fs";
import { join } from "node:path";

import { readJson, replaceFile } from "./json-file";

/** `addresses`: where the other computers were last in the local network, by their ids. */
type Saved = { signedIn: SignedIn; addresses: Record<string, string[]> };

const moved = (signedIn: SignedIn): SignedIn => ({ ...signedIn, gateway: currentGateway(signedIn.gateway) });

/**
 * The account this computer is signed in to, in `account.json`. Whoever has its root key can let any device in, so only
 * the person's user reads the file.
 */
export class AccountStore {
  readonly #file: string;
  #saved: Saved | undefined;

  constructor(home: string) {
    this.#file = join(home, "account.json");
    const saved = readJson<Partial<Saved>>(this.#file);
    // An older version kept a token there, which is good for nothing now.
    if (saved?.signedIn) this.#saved = { signedIn: moved(saved.signedIn), addresses: saved.addresses ?? {} };
  }

  now(): SignedIn | undefined {
    return this.#saved?.signedIn;
  }

  /** What is not to be told anywhere: with the root key anybody could let themselves in. */
  get secrets(): string[] {
    const now = this.now();
    if (!now) return [];
    const { token, identity, keys } = now;
    return [token, identity.privateKey, ...Object.values(keys)].filter((one) => typeof one === "string");
  }

  /** Whether this device belongs to the account, as far as this computer has heard. */
  has(id: string): boolean {
    return this.now()?.directory.devices.some(({ certificate }) => certificate.claims.id === id) ?? false;
  }

  /** Whether it may use this computer. One that is only controlled may use none. */
  mayCome(id: string): boolean {
    const claims = this.now()?.directory.devices.find(({ certificate }) => certificate.claims.id === id)?.certificate
      .claims;
    return claims !== undefined && !claims.controlled;
  }

  /** Whether this computer is only controlled. */
  get isControlled(): boolean {
    return this.now()?.certificate.claims.controlled === true;
  }

  set(signedIn: SignedIn | undefined): void {
    if (signedIn) return this.#save({ signedIn: moved(signedIn), addresses: this.#saved?.addresses ?? {} });
    this.#saved = undefined;
    rmSync(this.#file, { force: true });
  }

  addresses(id: string): string[] {
    return this.#saved?.addresses[id] ?? [];
  }

  setAddresses(id: string, addresses: string[]): void {
    if (!this.#saved || addresses.join() === this.addresses(id).join()) return;
    this.#save({ ...this.#saved, addresses: { ...this.#saved.addresses, [id]: addresses } });
  }

  #save({ signedIn, addresses }: Saved): void {
    this.#saved = { signedIn, addresses };
    // Those of a device that was removed go with it.
    this.#saved.addresses = Object.fromEntries(Object.entries(addresses).filter(([id]) => this.has(id)));
    replaceFile(this.#file, JSON.stringify(this.#saved));
  }
}
