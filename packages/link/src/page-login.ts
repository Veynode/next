import { createHandedKey, sealHanded, wordOfKey } from "@veynode/crypto";
import type { AskingDevice, HandedLogin } from "@veynode/protocol";

import { Ask, Refused } from "./gateway-ask";

const LOOK_MS = 2000;
/** Whoever makes an account on the way needs a while. */
const PATIENCE_MS = 30 * 60_000;

/** `controlled`: whether it asks to be only controlled. Undefined: that Veynode does not know of it yet. */
export type Asking = AskingDevice & { controlled?: boolean | undefined };

export type PageLogin = {
  /** Where the person signs in and lets the computer in. Nothing in it is a secret. */
  page: string;
  /** What they compare with the page. */
  word: string;
  /** Waits for the login code. */
  code: () => Promise<string>;
};

/** The way into an account for a computer where nobody types a password: a page of the gateway hands it a login code. */
export async function askOnPage(
  gateway: string,
  name: string,
  controlled = false,
  lookMs = LOOK_MS,
): Promise<PageLogin> {
  const { publicKey, take } = await waiting(new Ask(gateway, gateway, undefined, () => {}));
  await take().catch((error: unknown) => {
    if (error instanceof Refused && error.status === 404)
      throw new Error("This gateway is too old for that. Use a login code: its page shows one", { cause: error });
    throw error;
  });
  return {
    // After the `#`, so that no server on the way hears of it.
    page: `${gateway}/login#${new URLSearchParams({ key: publicKey, name, controlled: controlled ? "1" : "0" }).toString()}`,
    word: wordOfKey(publicKey),
    code: async () => {
      const code = await until(take, PATIENCE_MS, lookMs);
      if (code === undefined) throw new Error("Nobody let this computer in. Run vn login again");
      return code;
    },
  };
}

/** A key that a login code can be sealed for, and a look at whether one is there. */
async function waiting(ask: Ask) {
  const { publicKey, open } = await createHandedKey();
  const take = async () => {
    const { said } = await ask.post<HandedLogin>("/api/login/take", { to: publicKey });
    return said ? await open(said.sealed) : undefined;
  };
  return { publicKey, take };
}

async function until<T>(look: () => Promise<T | undefined>, ms: number, lookMs: number): Promise<T | undefined> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, lookMs));
    // The network may be away for a moment, while the person is on the page.
    const found = await look().catch(() => undefined);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** As long as what was scanned is good. */
export const SCAN_MS = 10 * 60_000;
/** What a computer shows to a phone. There is only a public key in it: whoever sees it can ask, and is not let in by it. */
export const scanPage = (gateway: string, key: string): string => `${gateway}/phone#${key}`;
/** Reads what follows the `#`. */
export const readScanned = (hash: string): string | undefined => /^#?([\w-]{43})$/.exec(hash)?.[1];

/** What the phone that scanned says of itself. Anybody can write it. */
export function readAsker(text: string | undefined): Asking | undefined {
  try {
    const { key, name } = JSON.parse(text ?? "") as Partial<Asking>;
    if (typeof key !== "string" || !/^[\w-]{43}$/.test(key)) return undefined;
    return { key, name: (typeof name === "string" && name.trim().slice(0, 100)) || "A phone" };
  } catch {
    return undefined;
  }
}

/** The way into an account for a phone that scanned `to`: it asks the computer that showed it, where the person says yes. */
export async function askByScan(
  { gateway, at = gateway }: { gateway: string; at?: string },
  to: string,
  name: string,
  lookMs = LOOK_MS,
): Promise<Omit<PageLogin, "page">> {
  const ask = new Ask(gateway, at, undefined, () => {});
  const { publicKey, take } = await waiting(ask);
  await ask.post("/api/login/ask", { to, sealed: await sealHanded(JSON.stringify({ key: publicKey, name }), to) });
  return {
    word: wordOfKey(publicKey),
    code: async () => {
      const code = await until(take, SCAN_MS, lookMs);
      if (code === undefined) throw new Error("The computer did not let this phone in. Scan a new code there");
      return code;
    },
  };
}

/** Reads what follows the `#`. Undefined: it is not whole. */
export function readAsking(hash: string): Asking | undefined {
  const asked = new URLSearchParams(hash.replace(/^#/, ""));
  const key = asked.get("key") ?? "";
  const name = asked.get("name")?.trim().slice(0, 100);
  if (!/^[\w-]{43}$/.test(key)) return undefined;
  const controlled = { "0": false, "1": true }[asked.get("controlled") ?? ""];
  return { key, name: name || "Computer", ...(controlled !== undefined && { controlled }) };
}
