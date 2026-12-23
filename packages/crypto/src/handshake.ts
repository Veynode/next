import { z } from "zod";

import {
  agree,
  type Bytes,
  bytesOf,
  concat,
  createEphemeral,
  type Identity,
  prove,
  proves,
  sign,
  verify,
} from "./keys";

const { subtle } = globalThis.crypto;

const key = z.string().regex(/^[\w-]{43}$/);
const signature = z.string().regex(/^[\w-]{86}$/);
/** `to`: the computer it is for, so that it is worth nothing at another one. `proof`: of an invitation. */
const hello = z.strictObject({ from: key, to: key, ephemeral: key, proof: key.optional(), signature });
const reply = z.strictObject({ ephemeral: key, signature });
export type Hello = z.infer<typeof hello>;
export type Reply = z.infer<typeof reply>;

/** What two computers say to each other from here on. Frames have to be opened in the order they were sealed. */
export type Session = {
  seal(plain: Uint8Array): Promise<Bytes>;
  open(frame: Uint8Array): Promise<Bytes>;
};

// Every field is base64url or empty, so the lines cannot run into one another.
const keysOf = ({ from, to, ephemeral }: Pick<Hello, "from" | "to" | "ephemeral">) =>
  ["veynode-hello-1", from, to, ephemeral].join("\n");
const helloOf = (said: Omit<Hello, "signature">) => bytesOf(`${keysOf(said)}\n${said.proof ?? ""}`);
const replyOf = (said: Hello, ephemeral: string) =>
  bytesOf(["veynode-reply-1", keysOf(said), said.proof ?? "", said.signature, ephemeral].join("\n"));

/** Begins with the computer `to`, which alone can answer. `invitation`: the secret it gave, when it does not know us. */
export async function startHandshake(
  { publicKey, privateKey }: Identity,
  to: string,
  invitation?: Uint8Array,
): Promise<{ hello: Hello; finish: (reply: unknown) => Promise<Session> }> {
  const { publicKey: ephemeral, privateKey: own } = await createEphemeral();
  const keys = { from: publicKey, to, ephemeral };
  const said = { ...keys, ...(invitation && { proof: await prove(concat(invitation), bytesOf(keysOf(keys))) }) };
  const sent: Hello = { ...said, signature: await sign(privateKey, helloOf(said)) };
  return {
    hello: sent,
    finish: async (message) => {
      const answer = reply.parse(message);
      const transcript = replyOf(sent, answer.ephemeral);
      if (!(await verify(to, answer.signature, transcript))) throw new Error("The answer is from another computer");
      return await sessionOf(await agree(own, answer.ephemeral), transcript, true);
    },
  };
}

/**
 * Answers a first message. `admits` says whether its sender may come in: `knows` tells whether it has the secret of an
 * invitation. That it is there now shows only the first frame that opens.
 */
export async function answerHandshake(
  { publicKey, privateKey }: Identity,
  message: unknown,
  admits: (from: string, knows: (invitation: Uint8Array) => Promise<boolean>) => boolean | Promise<boolean>,
): Promise<{ from: string; reply: Reply; session: Session }> {
  const said = hello.parse(message);
  if (said.to !== publicKey) throw new Error("This is for another computer");
  if (!(await verify(said.from, said.signature, helloOf(said)))) throw new Error("The signature is wrong");
  const { proof } = said;
  const knows = async (invitation: Uint8Array) =>
    proof !== undefined && (await proves(concat(invitation), proof, bytesOf(keysOf(said))));
  if (!(await admits(said.from, knows))) throw new Error("This computer is not known here");
  const { publicKey: ephemeral, privateKey: own } = await createEphemeral();
  const transcript = replyOf(said, ephemeral);
  return {
    from: said.from,
    reply: { ephemeral, signature: await sign(privateKey, transcript) },
    session: await sessionOf(await agree(own, said.ephemeral), transcript, false),
  };
}

async function sessionOf(secret: Bytes, transcript: Bytes, started: boolean): Promise<Session> {
  const material = await subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  const salt = await subtle.digest("SHA-256", transcript);
  const keyFor = (way: string) =>
    subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt, info: bytesOf(way) },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  const there = await keyFor("veynode-there");
  const back = await keyFor("veynode-back");
  const [mine, theirs] = started ? [there, back] : [back, there];
  let sealed = 0;
  let opened = 0;
  return {
    seal: async (plain) =>
      new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: ivOf(sealed++) }, mine, concat(plain))),
    open: async (frame) =>
      new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv: ivOf(opened++) }, theirs, concat(frame))),
  };
}

/** Never the same twice for one key: each direction has its own, and counts. */
function ivOf(count: number): Bytes {
  const iv = new Uint8Array(12);
  new DataView(iv.buffer).setBigUint64(4, BigInt(count));
  return iv;
}

/** A secret nobody can guess, for one invitation. */
export const createSecret = (): Bytes => globalThis.crypto.getRandomValues(new Uint8Array(16));
