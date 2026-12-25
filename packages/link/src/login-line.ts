import { halvesOfLogin } from "@veynode/crypto";
import { GATEWAY } from "@veynode/protocol";

/** What signs one more computer in. `secret` opens the root key, and no gateway gets it. */
export type LoginCode = { code: string; secret: string; gateway: string | undefined };

/** What follows `vn login` on the other computer. `short`: what both halves were made of. */
export const writeLogin = ({ code, secret, gateway }: LoginCode, short?: string): string =>
  `${short ?? `${code}.${secret}`}${gateway === undefined || gateway === GATEWAY ? "" : ` --server ${gateway}`}`;

/** Finds the code in what a person pasted: alone, or with all of the line around it. */
export function readLogin(text: string): LoginCode | undefined {
  const [, whole, secretHalf] = /\b(vn_[a-z2-7]{32})\.([a-z2-7]{32})\b/i.exec(text) ?? [];
  const [short] = /\bvn_[a-z2-7]{26}\b/i.exec(text) ?? [];
  const halves = whole && secretHalf ? { code: whole, secret: secretHalf } : short && halvesOfLogin(short);
  if (!halves) return undefined;
  const [, server] = /(?:--server[ =]|VEYNODE_ACCOUNT_URL=)["']?([^\s"']+)/.exec(text) ?? [];
  return { code: halves.code, secret: halves.secret.toUpperCase(), gateway: server && readGateway(server) };
}

/** The address of a gateway as somebody types it. It throws what is wrong with it. */
export function readGateway(text: string): string {
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    const address = url.origin + url.pathname.replace(/\/+$/, "");
    // Also in a line for a terminal it is only an address: a URL may have quotes and `$(…)` in it, even in its name.
    if (!url.username && !url.password && !url.search && !url.hash && /^https?:[\w./:[\]~-]+$/.test(address))
      return address;
  } catch {}
  throw new Error(`${text} is not the address of a gateway, such as https://gateway.example.com`);
}
