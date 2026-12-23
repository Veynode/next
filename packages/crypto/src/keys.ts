export type Bytes = Uint8Array<ArrayBuffer>;

/** A computer's own keys, or a browser's. The public one is its id. In base64url, or a key that only works where it is. */
export type Identity = { publicKey: string; privateKey: string | CryptoKey };

const { subtle } = globalThis.crypto;
const encoder = new TextEncoder();

export const bytesOf = (text: string): Bytes => encoder.encode(text);

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function fromBase64Url(text: string): Bytes {
  if (!/^[\w-]*$/.test(text)) throw new Error("Not base64url");
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (letter) => letter.charCodeAt(0));
}

export function concat(...parts: Uint8Array[]): Bytes {
  const all = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

export async function createIdentity(): Promise<Identity> {
  const pair = (await subtle.generateKey("Ed25519", true, ["sign", "verify"])) as CryptoKeyPair;
  return {
    publicKey: toBase64Url(new Uint8Array(await subtle.exportKey("raw", pair.publicKey))),
    privateKey: toBase64Url(new Uint8Array(await subtle.exportKey("pkcs8", pair.privateKey))),
  };
}

/** One for a browser, which can keep the key itself: no script there can read it, only use it. */
export async function createKeptIdentity(): Promise<Identity> {
  const pair = (await subtle.generateKey("Ed25519", false, ["sign", "verify"])) as CryptoKeyPair;
  return {
    publicKey: toBase64Url(new Uint8Array(await subtle.exportKey("raw", pair.publicKey))),
    privateKey: pair.privateKey,
  };
}

export async function sign(privateKey: string | CryptoKey, message: Bytes): Promise<string> {
  const key =
    typeof privateKey === "string"
      ? await subtle.importKey("pkcs8", fromBase64Url(privateKey), "Ed25519", false, ["sign"])
      : privateKey;
  return toBase64Url(new Uint8Array(await subtle.sign("Ed25519", key, message)));
}

export async function verify(publicKey: string, signature: string, message: Bytes): Promise<boolean> {
  try {
    const key = await subtle.importKey("raw", fromBase64Url(publicKey), "Ed25519", false, ["verify"]);
    return await subtle.verify("Ed25519", key, fromBase64Url(signature), message);
  } catch {
    return false;
  }
}

/** A key for one conversation. Its private half cannot be read, and is gone with the conversation. */
export async function createEphemeral(): Promise<{ publicKey: string; privateKey: CryptoKey }> {
  const pair = (await subtle.generateKey("X25519", false, ["deriveBits"])) as CryptoKeyPair;
  return {
    publicKey: toBase64Url(new Uint8Array(await subtle.exportKey("raw", pair.publicKey))),
    privateKey: pair.privateKey,
  };
}

export async function agree(privateKey: CryptoKey, publicKey: string): Promise<Bytes> {
  const theirs = await subtle.importKey("raw", fromBase64Url(publicKey), "X25519", false, []);
  const secret = new Uint8Array(await subtle.deriveBits({ name: "X25519", public: theirs }, privateKey, 256));
  // A point that gives the same secret with every key.
  if (secret.every((byte) => byte === 0)) throw new Error("A weak key");
  return secret;
}

const hmacKey = (secret: Bytes) =>
  subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

/** Shows that one knows the secret, for this message only. */
export const prove = async (secret: Bytes, message: Bytes): Promise<string> =>
  toBase64Url(new Uint8Array(await subtle.sign("HMAC", await hmacKey(secret), message)));

export async function proves(secret: Bytes, proof: string, message: Bytes): Promise<boolean> {
  return await subtle.verify("HMAC", await hmacKey(secret), fromBase64Url(proof), message);
}
