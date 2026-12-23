import { concat, fromBase64Url, toBase64Url } from "@veynode/crypto";

/** What a code says: the computer that gave it, where it is, and the secret that lets one other computer in. */
export type Invite = { key: string; secret: Uint8Array; addresses: string[] };

/** `host:port`, and nothing that could make another address of it. */
export const ADDRESS = /^[\w.-]{1,200}:\d{1,5}$/;

const VERSION = 1;
const KEY_BYTES = 32;
const SECRET_BYTES = 16;
const HEAD = 1 + KEY_BYTES + SECRET_BYTES;

/** `[u8 version][key][secret][addresses, with spaces between]` */
export const writeInvite = ({ key, secret, addresses }: Invite): string =>
  toBase64Url(
    concat(Uint8Array.of(VERSION), fromBase64Url(key), secret, new TextEncoder().encode(addresses.join(" "))),
  );

/** Undefined for what is no code. */
export function readInvite(code: string): Invite | undefined {
  try {
    const bytes = fromBase64Url(code.trim());
    const addresses = new TextDecoder().decode(bytes.subarray(HEAD)).split(" ");
    if (bytes[0] !== VERSION || !addresses.every((address) => ADDRESS.test(address))) return undefined;
    return {
      key: toBase64Url(bytes.subarray(1, 1 + KEY_BYTES)),
      secret: bytes.slice(1 + KEY_BYTES, HEAD),
      addresses,
    };
  } catch {
    return undefined;
  }
}
