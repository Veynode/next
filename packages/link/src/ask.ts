import { createSecret, toBase64Url } from "@veynode/crypto";
import { z } from "zod";

import type { Stream } from "./connection";

/** What a stream is opened for by a browser that wants to be let in. */
export const ASK = "ask";

/*
 * How the two make a number that a person can compare. The browser has the computer's key only from the account service,
 * so somebody in between could have given each side a key of their own. The keys are in the number, and the browser is
 * bound to its nonce before it hears the computer's: whoever is in between can only guess, once for each time it is shown.
 */
const nonce = z.string().regex(/^[\w-]{22}$/);
/** From the browser. */
const commitment = z.strictObject({ commit: z.string().regex(/^[\w-]{43}$/) });
const opening = z.strictObject({ nonce: nonce.nullable() });
/** In place of its nonce, or after it: the person does not want it any more. A connection that is lost does not say so. */
export const GIVE_UP = JSON.stringify({ nonce: null });
/** From the computer: its nonce, and later what the person said. `busy`: another browser asks, or too many did. */
const answer = z.union([z.object({ nonce }), z.object({ said: z.enum(["allowed", "refused", "busy"]) })]);
export type AskAnswer = z.infer<typeof answer>;

const hashOf = async (...lines: string[]) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(lines.join("\n"))));

export const createNonce = (): string => toBase64Url(createSecret());
export const commitTo = async (browser: string, computer: string, own: string): Promise<string> =>
  toBase64Url(await hashOf("veynode-ask-commit-1", browser, computer, own));
export async function numberOf(browser: string, computer: string, own: string, theirs: string): Promise<string> {
  const hash = await hashOf("veynode-ask-number-1", browser, computer, own, theirs);
  return String(new DataView(hash.buffer).getUint32(0) % 1_000_000).padStart(6, "0");
}

export const readCommit = (text: unknown) => commitment.parse(JSON.parse(String(text))).commit;
export const readOpening = (text: unknown) => opening.parse(JSON.parse(String(text))).nonce;

/** One asking, as the browser has it. It goes on over another connection with the same number, as after a locked screen. */
export type Asking = { readonly nonce: string; theirs?: string };

/** Asks the computer `computer`, over a stream that was opened for `ASK` on a connection with exactly that key. */
export async function ask(
  stream: Stream,
  { browser, computer, asking }: { browser: string; computer: string; asking: Asking },
  on: { number: (number: string) => void; said: (said: "allowed" | "refused" | "busy" | "gone") => void },
): Promise<void> {
  let opened = false;
  const hear = async (data: unknown) => {
    const heard = answer.parse(JSON.parse(String(data)));
    if ("said" in heard) return on.said(heard.said);
    // The number is made of the first one it heard. Another one could be chosen to fit, now that ours is known.
    if (opened || (asking.theirs !== undefined && asking.theirs !== heard.nonce)) return on.said("gone");
    opened = true;
    asking.theirs = heard.nonce;
    stream.send(JSON.stringify({ nonce: asking.nonce }));
    on.number(await numberOf(browser, computer, asking.nonce, heard.nonce));
  };
  stream.onMessage = (data) => hear(data).catch(() => stream.close());
  stream.send(JSON.stringify({ commit: await commitTo(browser, computer, asking.nonce) }));
}
