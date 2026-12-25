import type { AskingDevice } from "@veynode/protocol";

/*
 * What the addresses say that `page-login.ts` makes. Apart from it, as every page of a gateway reads its address before
 * anything else, and the keys of a password are 13 kB that only a sign-in needs.
 */

export type Asking = AskingDevice;

/** Reads what follows the `#` of a page that lets a computer in. Undefined: it is not whole. */
export function readAsking(hash: string): Asking | undefined {
  const asked = new URLSearchParams(hash.replace(/^#/, ""));
  const key = asked.get("key") ?? "";
  const name = asked.get("name")?.trim().slice(0, 100);
  return /^[\w-]{43}$/.test(key) ? { key, name: name || "Computer" } : undefined;
}

/** The key that follows the `#` of a page that a phone has scanned. */
export const readScanned = (hash: string): string | undefined => /^#?([\w-]{43})$/.exec(hash)?.[1];
