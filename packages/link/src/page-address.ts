import type { AskingDevice } from "@veynode/protocol";

/*
 * What the addresses say that `page-login.ts` makes. Apart from it, as every page of a gateway reads its address before
 * anything else, and the keys of a password are 13 kB that only a sign-in needs.
 */

/** `controlled`: whether it asks to be only controlled. Undefined: that Veynode does not know of it yet. */
export type Asking = AskingDevice & { controlled?: boolean | undefined };

/** Reads what follows the `#` of a page that lets a computer in. Undefined: it is not whole. */
export function readAsking(hash: string): Asking | undefined {
  const asked = new URLSearchParams(hash.replace(/^#/, ""));
  const key = asked.get("key") ?? "";
  const name = asked.get("name")?.trim().slice(0, 100);
  if (!/^[\w-]{43}$/.test(key)) return undefined;
  const controlled = { "0": false, "1": true }[asked.get("controlled") ?? ""];
  return { key, name: name || "Computer", ...(controlled !== undefined && { controlled }) };
}

/** The key that follows the `#` of a page that a phone has scanned. */
export const readScanned = (hash: string): string | undefined => /^#?([\w-]{43})$/.exec(hash)?.[1];
