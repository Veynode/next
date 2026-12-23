import { type Identity, sign } from "@veynode/crypto";
import {
  type Account,
  type accountRequests,
  type DeviceKind,
  deviceWords,
  type MyAccount,
  type Params,
} from "@veynode/protocol";

const PATIENCE_MS = 15_000;

export type AccountClientOptions = {
  /** What the service is called in what a device signs. */
  service: string;
  /** Where it is, if that is not its name. */
  at?: string;
  kind: DeviceKind;
  /** Keeps with which token this device is signed in. */
  store: { readonly token: string | undefined; set(token: string | undefined): void };
  identity: () => Promise<Identity>;
  /** What the others call this device. */
  name: () => string;
};

/**
 * The account this device is signed in to. It says who the person is and which devices they have; which of them may
 * control a computer is not asked of it, but of that computer.
 */
export class AccountClient {
  constructor(private readonly options: AccountClientOptions) {}

  /** Null: signed out, here or from another device. */
  async read(): Promise<MyAccount | null> {
    if (this.options.store.token === undefined) return null;
    const account = await this.#ask<Account>("/api/account");
    return account && { ...account, here: (await this.options.identity()).publicKey };
  }

  async sendCode({ email }: Params<"account/code">): Promise<void> {
    await this.#ask("/api/code", { email });
  }

  async signIn({ email, code }: Params<"account/sign_in">): Promise<void> {
    const { service, kind, store, identity, name } = this.options;
    const { publicKey: id, privateKey } = await identity();
    const proof = await sign(privateKey, new TextEncoder().encode(deviceWords(service, email, code)));
    const device = { id, name: name().slice(0, 100), kind };
    const signedIn = await this.#ask<{ token: string }>("/api/sign-in", { email, code, device, proof });
    store.set(signedIn!.token);
  }

  async signOut(): Promise<void> {
    await this.#ask("/api/sign-out", {});
    this.options.store.set(undefined);
  }

  async removeDevice({ id }: Params<"account/remove_device">): Promise<void> {
    await this.#ask("/api/device/remove", { id });
  }

  async delete({ code }: Params<"account/delete">): Promise<void> {
    if ((await this.read()) === null) throw new Error("You are signed out. Sign in again to delete the account");
    await this.#ask("/api/account/delete", { code });
    this.options.store.set(undefined);
  }

  /** Null when the service says that this device is signed out: then it is. */
  async #ask<T>(path: "/api/account" | keyof typeof accountRequests, body?: object): Promise<T | null> {
    const { service, at = service, store } = this.options;
    const { token } = store;
    let answer: Response;
    try {
      answer = await fetch(at + path, {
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
      // Said of this token. Somebody may have signed in with another one meanwhile.
      if (store.token === token) store.set(undefined);
      return null;
    }
    const said = (await answer.json().catch(() => undefined)) as T | { error: string } | undefined;
    if (answer.ok && said !== undefined) return said as T;
    throw new Error(
      (said as { error?: string } | undefined)?.error ?? "The account service has a problem. Try again later",
    );
  }
}
