import type { PushAddress } from "@veynode/protocol";
import { createCipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";

import type { PushBrowser, PushStore } from "../store/push-store";

/**
 * The push services of the browsers there are. This computer asks no other address: who says one is a page, and could
 * have it ask something in the network here.
 */
const SERVICES =
  /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;

export function isPushService(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port, username, password } = new URL(endpoint);
  return protocol === "https:" && port === "" && !username && !password && SERVICES.test(hostname);
}

/** The one record that a push service takes. */
const RECORD = 4096;
/** What fits in it, beside the head, the tag and the mark at its end. */
export const MOST_PUSHED = RECORD - 86 - 16 - 1;
/** A phone that was off this long is told nothing old. */
const KEPT_S = 4 * 3600;
/** Apple takes a signature for at most a day. */
const SIGNED_S = 12 * 3600;
const TIMEOUT_MS = 15_000;
/** This long after a push service could not be reached it is asked once more. */
const AGAIN_MS = 30_000;

const bytes = (text: string) => Buffer.from(text, "base64url");
const info = (text: string) => Buffer.from(`${text}\0`);

/** Encrypts it for that browser alone, as Web Push has it (RFC 8291). `fixed`: for a test. */
export function sealPush(
  text: Uint8Array,
  { p256dh, auth }: Pick<PushAddress, "p256dh" | "auth">,
  fixed?: { privateKey: string; salt: string },
): Buffer<ArrayBuffer> {
  const ours = createECDH("prime256v1");
  if (fixed) ours.setPrivateKey(bytes(fixed.privateKey));
  else ours.generateKeys();
  const salt = fixed ? bytes(fixed.salt) : randomBytes(16);
  const [from, to] = [ours.getPublicKey(), bytes(p256dh)];
  const derive = (key: Buffer, salt: Buffer, about: Buffer, length: number) =>
    Buffer.from(hkdfSync("sha256", key, salt, about, length));
  const secret = derive(ours.computeSecret(to), bytes(auth), Buffer.concat([info("WebPush: info"), to, from]), 32);
  const key = derive(secret, salt, info("Content-Encoding: aes128gcm"), 16);
  const cipher = createCipheriv("aes-128-gcm", key, derive(secret, salt, info("Content-Encoding: nonce"), 12));
  const head = Buffer.alloc(5);
  head.writeUInt32BE(RECORD);
  head[4] = from.length;
  // The 2 says that no record follows.
  return Buffer.concat([
    salt,
    head,
    from,
    cipher.update(text),
    cipher.update(Buffer.of(2)),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}

/** Says to the push service that it comes from who the browser gave its address to (RFC 8292). */
async function signed({ endpoint, publicKey, privateKey }: PushAddress): Promise<string> {
  const point = bytes(publicKey);
  const [x, y] = [point.subarray(1, 33), point.subarray(33)].map((half) => half.toString("base64url"));
  const algorithm = { name: "ECDSA", namedCurve: "P-256" };
  const jwk = { kty: "EC", crv: "P-256", x: x!, y: y!, d: privateKey };
  const key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["sign"]);
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = {
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + SIGNED_S,
    // Whom the service can write to. Apple refuses one without it.
    sub: "https://veynode.com",
  };
  const said = `${part({ typ: "JWT", alg: "ES256" })}.${part(claims)}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, Buffer.from(said));
  return `vapid t=${said}.${Buffer.from(signature).toString("base64url")}, k=${publicKey}`;
}

/**
 * Hands a text to the browser's push service, and gives its status: 404 and 410 say that the browser is not there any
 * more. `topic`: what waits there for a phone that is off is replaced by a newer one of the same.
 */
async function push(address: PushAddress, text: string, topic: string): Promise<number> {
  const response = await fetch(address.endpoint, {
    method: "POST",
    headers: {
      authorization: await signed(address),
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: String(KEPT_S),
      // Else a phone that lies there gets it when it wakes up by itself.
      urgency: "high",
      topic: new Bun.CryptoHasher("sha256").update(topic).digest("base64url").slice(0, 32),
    },
    body: sealPush(Buffer.from(text), address),
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return response.status;
}

/** Tells one of `pushes`, which is forgotten when it is not there any more. `isAgain`: the service was asked before. */
export async function pushTo(
  pushes: PushStore,
  browser: PushBrowser,
  text: string,
  topic: string,
  isAgain = false,
): Promise<void> {
  const { endpoint } = browser.push;
  const status = await push(browser.push, text, topic).catch((error: unknown) => String(error));
  if (status === 404 || status === 410) return pushes.keep((one) => one.push.endpoint !== endpoint);
  if (typeof status === "number" && status < 300) return;
  console.warn(`${new URL(endpoint).hostname} did not take a notice: ${status}`);
  if (!isAgain && (typeof status === "string" || status === 429 || status >= 500))
    setTimeout(() => void pushTo(pushes, browser, text, topic, true), AGAIN_MS).unref();
}
