import { createHandedKey, wordOfKey } from "@veynode/crypto";
import type { HandedLogin } from "@veynode/protocol";

import { Ask, Refused } from "./gateway-ask";

const LOOK_MS = 2000;
/** Whoever makes an account on the way needs a while. */
const PATIENCE_MS = 30 * 60_000;

/** A computer that asks to be let in. `key`: what its login code is sealed for. `name`: what it says it is called. */
export type Asking = { key: string; name: string };

export type PageLogin = {
  /** Where the person signs in and lets the computer in. Nothing in it is a secret. */
  page: string;
  /** What they compare with the page. */
  word: string;
  /** Waits for the login code. */
  code: () => Promise<string>;
};

/** The way into an account for a computer where nobody types a password: a page of the gateway hands it a login code. */
export async function askOnPage(gateway: string, name: string, lookMs = LOOK_MS): Promise<PageLogin> {
  const { publicKey, open } = await createHandedKey();
  const ask = new Ask(gateway, gateway, undefined, () => {});
  const take = async () => {
    const { said } = await ask.post<HandedLogin>("/api/login/take", { to: publicKey });
    return said ? await open(said.sealed) : undefined;
  };
  try {
    await take();
  } catch (error) {
    if (error instanceof Refused && error.status === 404)
      throw new Error("This gateway is too old for that. Use a login code: its page shows one", { cause: error });
    throw error;
  }
  return {
    // After the `#`, so that no server on the way hears of it.
    page: `${gateway}/login#${new URLSearchParams({ key: publicKey, name }).toString()}`,
    word: wordOfKey(publicKey),
    code: async () => {
      const end = Date.now() + PATIENCE_MS;
      while (Date.now() < end) {
        await new Promise((resolve) => setTimeout(resolve, lookMs));
        // The network may be away for a moment, while the person is on the page.
        const code = await take().catch(() => undefined);
        if (code !== undefined) return code;
      }
      throw new Error("Nobody let this computer in. Run vn login again");
    },
  };
}

/** Reads what follows the `#`. Undefined: it is not whole. */
export function readAsking(hash: string): Asking | undefined {
  const asked = new URLSearchParams(hash.replace(/^#/, ""));
  const key = asked.get("key") ?? "";
  const name = asked.get("name")?.trim().slice(0, 100);
  return /^[\w-]{43}$/.test(key) ? { key, name: name || "Computer" } : undefined;
}
