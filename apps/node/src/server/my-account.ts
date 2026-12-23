import { type Identity, sign } from "@veynode/crypto";
import { type Account, type accountRequests, deviceWords, type MyAccount, type Params } from "@veynode/protocol";

import type { AccountStore } from "../store/account-store";

const PATIENCE_MS = 15_000;

/**
 * The account this computer is signed in to. It says who the person is and which devices they have; which computer may
 * come in here is not asked of it, but of computers.ts.
 */
export class MyAccountClient {
  constructor(
    private readonly store: AccountStore,
    private readonly identity: () => Promise<Identity>,
    private readonly name: () => string,
  ) {}

  /** Null: signed out, here or from another device. */
  async read(): Promise<MyAccount | null> {
    if (this.store.token === undefined) return null;
    const account = await this.#ask<Account>("/api/account");
    return account && { ...account, here: (await this.identity()).publicKey };
  }

  async sendCode({ email }: Params<"account/code">): Promise<void> {
    await this.#ask("/api/code", { email });
  }

  async signIn({ email, code }: Params<"account/sign_in">): Promise<void> {
    const { publicKey: id, privateKey } = await this.identity();
    const words = new TextEncoder().encode(deviceWords(this.store.service, email, code));
    const proof = await sign(privateKey, words);
    const device = { id, name: this.name().slice(0, 100) };
    const signedIn = await this.#ask<{ token: string }>("/api/sign-in", { email, code, device, proof });
    this.store.set(signedIn!.token);
  }

  async signOut(): Promise<void> {
    await this.#ask("/api/sign-out", {});
    this.store.set(undefined);
  }

  async removeDevice({ id }: Params<"account/remove_device">): Promise<void> {
    await this.#ask("/api/device/remove", { id });
  }

  async delete({ code }: Params<"account/delete">): Promise<void> {
    await this.#ask("/api/account/delete", { code });
    this.store.set(undefined);
  }

  /** Null when the service says that this computer is signed out: then it is. */
  async #ask<T>(path: "/api/account" | keyof typeof accountRequests, body?: object): Promise<T | null> {
    const { service, token } = this.store;
    let answer: Response;
    try {
      answer = await fetch(service + path, {
        method: body ? "POST" : "GET",
        headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
        redirect: "error",
        signal: AbortSignal.timeout(PATIENCE_MS),
        ...(body && { body: JSON.stringify(body) }),
      });
    } catch (error) {
      throw new Error("The account service cannot be reached. Try again later", { cause: error });
    }
    if (answer.status === 401) {
      this.store.set(undefined);
      return null;
    }
    const said = (await answer.json().catch(() => undefined)) as T | { error: string } | undefined;
    if (answer.ok && said !== undefined) return said as T;
    throw new Error(
      (said as { error?: string } | undefined)?.error ?? "The account service has a problem. Try again later",
    );
  }
}
