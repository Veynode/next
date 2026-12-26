import { argon2idAsync } from "@noble/hashes/argon2.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";

import {
  agree,
  type Bytes,
  bytesOf,
  concat,
  createEphemeral,
  createIdentity,
  fromBase64Url,
  hashOf,
  toBase64Url,
} from "./keys";

/*
 * What a person's password, recovery code, login code and passkey do. The account has one root key, which vouches for its
 * devices, and the gateway has only copies of it that these open. All of this is as in the Veynode before, to the
 * letter: the accounts are the same, and another salt, cost or word here would open none of them.
 */

const { subtle } = globalThis.crypto;

/** Part of the keys that come of it: never change it. About half a second on a laptop, and 64 MiB. */
const COST = { m: 65_536, t: 3, p: 1, dkLen: 64, asyncTick: 50 };
const ROOT = bytesOf("veynode-root-wrap-2");
const CODE = bytesOf("veynode-code-seal-1");
const NAME = bytesOf("veynode-node-name-1");

/** `authKey` is what the gateway gets as the password. `wrapKey` opens the root key, and the gateway never gets it. */
export type PasswordKeys = { authKey: string; wrapKey: string };

const usages: KeyUsage[] = ["encrypt", "decrypt"];
const materialOf = (secret: Bytes) => subtle.importKey("raw", secret, "HKDF", false, ["deriveKey", "deriveBits"]);
const wayOf = (salt: Bytes, info: string) => ({ name: "HKDF", hash: "SHA-256", salt, info: bytesOf(info) });
/** A key that can be used and kept, and not read. */
const keyFrom = async (secret: Bytes, salt: Bytes, info: string): Promise<CryptoKey> =>
  subtle.deriveKey(wayOf(salt, info), await materialOf(secret), { name: "AES-GCM", length: 256 }, false, usages);

export async function keysOfPassword(email: string, password: string): Promise<PasswordKeys> {
  const salt = await hashOf(bytesOf(`veynode-account-salt-1\n${email.trim().toLowerCase()}`));
  const stretched = concat(await argon2idAsync(password.normalize("NFKC"), salt, COST));
  const material = await materialOf(stretched);
  const part = async (info: string) =>
    toBase64Url(new Uint8Array(await subtle.deriveBits(wayOf(salt, info), material, 256)));
  return { authKey: await part("veynode-auth-1"), wrapKey: await part("veynode-wrap-1") };
}
/** As a browser keeps it: no script there can read it, only use it. */
export const importWrapKey = (wrapKey: string): Promise<CryptoKey> =>
  subtle.importKey("raw", fromBase64Url(wrapKey), "AES-GCM", false, usages);

/** One that only this device has, for a root key that no password was typed for. */
export const createWrapKey = (): Promise<CryptoKey> =>
  subtle.generateKey({ name: "AES-GCM", length: 256 }, false, usages);

export const PASSWORD_LENGTH = { least: 12, most: 128 };

const lengthOf = (password: string) => [...password.normalize("NFKC")].length;
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const hasEmail = (password: string, email: string) => {
  const [name = ""] = email.trim().split("@");
  return name.length >= 4 && plain(password).includes(plain(name));
};
const hasOurName = (password: string) => plain(password).includes("veynode");

/** What `passwordProblem` asks for, each by itself, for who is still writing one. A short one is always easy to guess. */
export async function passwordChecks(password: string, email: string) {
  const isLong = lengthOf(password) >= PASSWORD_LENGTH.least;
  return {
    isLong,
    isWithoutEmail: password !== "" && !hasEmail(password, email),
    isHardToGuess: isLong && !hasOurName(password) && !(await isCommon(password)),
  };
}

/** The gateway never sees the password, so this is the only place that looks at it. */
export async function passwordProblem(password: string, email: string): Promise<string | undefined> {
  const { least, most } = PASSWORD_LENGTH;
  const length = lengthOf(password);
  if (length < least) return `The password needs at least ${least} characters`;
  if (length > most) return `The password can have ${most} characters at most`;
  if (hasEmail(password, email)) return "The password should not have your email in it";
  if (hasOurName(password)) return "The password should not have the name Veynode in it";
  return (await isCommon(password)) ? "This password is too easy to guess. Choose another one" : undefined;
}

async function isCommon(password: string): Promise<boolean> {
  // Only who sets a password needs it.
  const { COMMON_PASSWORDS } = await import("./common-passwords");
  const common = fromBase64Url(COMMON_PASSWORDS);
  const text = new TextEncoder().encode(password.normalize("NFKC").toLowerCase());
  const [a, b, c] = new Uint8Array(await subtle.digest("SHA-256", text));
  for (let at = 0; at < common.length; at += 3)
    if (common[at] === a && common[at + 1] === b && common[at + 2] === c) return true;
  return false;
}

async function seal(key: CryptoKey, plain: Bytes, context?: Bytes): Promise<string> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const way = { name: "AES-GCM", iv, ...(context && { additionalData: context }) };
  return toBase64Url(concat(iv, new Uint8Array(await subtle.encrypt(way, key, plain))));
}

/** Undefined when this key is not the one. */
async function open(key: CryptoKey, sealed: string, context?: Bytes): Promise<Bytes | undefined> {
  try {
    const bytes = fromBase64Url(sealed);
    const way = { name: "AES-GCM", iv: bytes.slice(0, 12), ...(context && { additionalData: context }) };
    return new Uint8Array(await subtle.decrypt(way, key, bytes.slice(12)));
  } catch {
    return undefined;
  }
}

/** The key that vouches for the devices of an account. */
export const createRoot = createIdentity as () => Promise<{ publicKey: string; privateKey: string }>;

export const wrapRoot = (root: string, key: CryptoKey): Promise<string> => seal(key, fromBase64Url(root), ROOT);
export async function unwrapRoot(wrapped: string, key: CryptoKey): Promise<string | undefined> {
  const root = await open(key, wrapped, ROOT);
  return root && toBase64Url(root);
}

const random = (length: number, letters: string): string =>
  // Both alphabets have 32 letters, so each is as likely as the others.
  Array.from(globalThis.crypto.getRandomValues(new Uint8Array(length)), (byte) => letters[byte & 31]).join("");

/** Without the letters that look like others: it is read off paper. */
const RECOVERY_LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const createRecoveryCode = (): string => random(24, RECOVERY_LETTERS).replace(/(.{4})(?!$)/g, "$1-");
/** The key that a recovery code opens the root key's second copy with. Undefined for what is no such code. */
export async function keyOfRecoveryCode(code: string, account: string): Promise<CryptoKey | undefined> {
  const plain = code.toUpperCase().replace(/[\s-]/g, "").replaceAll("O", "0").replace(/[IL]/g, "1");
  if (!/^[0-9A-HJKMNP-TV-Z]{24}$/.test(plain)) return undefined;
  return await keyFrom(bytesOf(plain), bytesOf(`veynode-recovery-1\n${account}`), "veynode-recovery-wrap-1");
}

const LOGIN_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const LOGIN = bytesOf("veynode-login-code-1");
/**
 * What a person carries to another computer: 130 bits, of which both halves of a login code are made. Not fewer: whoever
 * has what the gateway keeps could else try them all, and with the right one open the root key.
 */
export const createShortLogin = (): string => `vn_${random(26, LOGIN_LETTERS)}`;
/**
 * The gateway knows `code`, and the root key sealed with `secret`. Neither says anything of the other, or of what they
 * were made of. Not with `subtle`, which would have everybody wait who only reads a line.
 */
export function halvesOfLogin(short: string): { code: string; secret: string } {
  const seed = bytesOf(short.replace(/^vn_/i, "").toUpperCase());
  const half = (info: string) =>
    Array.from(hkdf(sha256, seed, LOGIN, bytesOf(info), 32), (byte) => LOGIN_LETTERS[byte & 31]).join("");
  return { code: `vn_${half("code")}`, secret: half("secret") };
}
const keyOfLoginSecret = (secret: string) => keyFrom(bytesOf(secret.toUpperCase()), CODE, "veynode-code-seal-key");
export const sealForLogin = async (root: string, secret: string): Promise<string> =>
  // Its letters, not its bytes, unlike the other copies.
  await seal(await keyOfLoginSecret(secret), bytesOf(root), CODE);
export async function openForLogin(sealed: string, secret: string): Promise<string | undefined> {
  const root = await open(await keyOfLoginSecret(secret), sealed, CODE);
  return root && new TextDecoder().decode(root);
}

/** For a code that is good without the root key: 160 bits. */
export const createLoginSecret = (): string => random(32, LOGIN_LETTERS);
/**
 * What the code for a computer that is only controlled does: `place` is where the gateway has what is sealed with it. That
 * is never the root key.
 */
const INVITED = bytesOf("veynode-next-invited-1");
const keyOfInvited = (secret: string) => keyFrom(bytesOf(secret), INVITED, "veynode-next-invited-key");
export const placeOfInvited = async (secret: string): Promise<string> =>
  toBase64Url(await hashOf(bytesOf(`veynode-next-invited-place-1\n${secret}`)));
export const sealInvited = async (invited: string, secret: string): Promise<string> =>
  await seal(await keyOfInvited(secret), bytesOf(invited), INVITED);
export async function openInvited(sealed: string, secret: string): Promise<string | undefined> {
  const invited = await open(await keyOfInvited(secret), sealed, INVITED);
  return invited && new TextDecoder().decode(invited);
}

const HANDED = "veynode-handed-login-1";
const keyOfHanded = (secret: Bytes, to: string, ephemeral: string) =>
  keyFrom(secret, bytesOf(`${to}\n${ephemeral}`), HANDED);
/**
 * Seals a login code for the device that has the key `to`, or what a phone says to the computer that let itself be
 * scanned: it goes there over the gateway, which cannot open it.
 */
export async function sealHanded(login: string, to: string): Promise<string> {
  const { publicKey, privateKey } = await createEphemeral();
  const key = await keyOfHanded(await agree(privateKey, to), to, publicKey);
  return publicKey + (await seal(key, bytesOf(login)));
}
/** `open`: undefined for what was not sealed for this key. The private half stays in here. */
export async function createHandedKey(): Promise<{
  publicKey: string;
  open: (sealed: string) => Promise<string | undefined>;
}> {
  const { publicKey, privateKey } = await createEphemeral();
  return {
    publicKey,
    open: async (sealed) => {
      const ephemeral = sealed.slice(0, publicKey.length);
      const secret = await agree(privateKey, ephemeral).catch(() => undefined);
      const login =
        secret && (await open(await keyOfHanded(secret, publicKey, ephemeral), sealed.slice(ephemeral.length)));
      return login && new TextDecoder().decode(login);
    },
  };
}
/** What the person compares in the terminal and on the page, so that they let in their own computer and no other. */
export const wordOfKey = (publicKey: string): string =>
  Array.from(fromBase64Url(publicKey).slice(0, 8), (byte) => RECOVERY_LETTERS[byte & 31])
    .join("")
    .replace(/^.{4}/, "$&-");

/** The key that the names of the devices are sealed with, so that the gateway does not read them. */
export const keyOfNames = (root: string): Promise<CryptoKey> =>
  keyFrom(fromBase64Url(root), NAME, "veynode-node-name-key");
/** The same key to give away: it opens the names and nothing else, and the root key does not come of it. */
export const lettersOfNames = async (root: string): Promise<string> => {
  const way = wayOf(NAME, "veynode-node-name-key");
  return toBase64Url(new Uint8Array(await subtle.deriveBits(way, await materialOf(fromBase64Url(root)), 256)));
};
export const readKeyOfNames = (letters: string): Promise<CryptoKey> => importWrapKey(letters);
export const sealName = (name: string, key: CryptoKey): Promise<string> => seal(key, bytesOf(name.slice(0, 100)));
export async function openName(sealed: string, key: CryptoKey): Promise<string | undefined> {
  const name = await open(key, sealed);
  return name && new TextDecoder().decode(name);
}

/** What a passkey is asked for besides showing that it is there. It answers with 32 bytes that are the same each time. */
export const PASSKEY_INPUT = bytesOf("veynode-passkey-1");
/** `id` finds the root key's copy for this passkey, and `key` opens it. Nobody without the passkey can know either. */
export async function keysOfPasskey(secret: Bytes): Promise<{ id: string; key: CryptoKey }> {
  const id = await subtle.deriveBits(wayOf(PASSKEY_INPUT, "veynode-passkey-id"), await materialOf(secret), 256);
  return { id: toBase64Url(new Uint8Array(id)), key: await keyFrom(secret, PASSKEY_INPUT, "veynode-passkey-key") };
}
/** The keys of the password, for whoever has opened the root key with a passkey: they sign in without typing it. */
const keyOfSignIn = (root: string) => keyFrom(fromBase64Url(root), PASSKEY_INPUT, "veynode-passkey-sign-in");
export const sealSignIn = async (root: string, keys: PasswordKeys & { email: string }): Promise<string> =>
  await seal(await keyOfSignIn(root), bytesOf(JSON.stringify(keys)));
export async function openSignIn(
  root: string,
  sealed: string,
): Promise<(PasswordKeys & { email: string }) | undefined> {
  const keys = await open(await keyOfSignIn(root), sealed);
  return keys && (JSON.parse(new TextDecoder().decode(keys)) as PasswordKeys & { email: string });
}
