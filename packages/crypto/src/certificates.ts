import type { Certificate, Removals } from "@veynode/protocol";

import { bytesOf, hashOf, sign, toBase64Url, verify } from "./keys";

/*
 * Which devices an account has says its root key, not the gateway that keeps the list: it signs a certificate for each of
 * them, and the list of those that were removed.
 */

const YEAR_MS = 365 * 24 * 3600_000;
const LASTS_MS = 2 * YEAR_MS;
/** A computer that is only controlled has no root key to make itself a new one with. */
const CONTROLLED_MS = 20 * YEAR_MS;
/** With less left than this a device makes itself a new one. */
export const RENEW_MS = 30 * 24 * 3600_000;
/** The clock of a computer may be wrong. */
const EARLIER_MS = 24 * 3600_000;

// Not the words of the Veynode before: its devices have other certificates of the same root key, and neither counts there.
const certificateWords = ({ account, id, kind, from, until, controlled }: Certificate["claims"]) =>
  // In what is signed: nobody can leave it out.
  bytesOf(
    JSON.stringify(["veynode-next-device-1", account, id, kind, from, until, ...(controlled ? ["controlled"] : [])]),
  );
const removalWords = ({ account, serial, ids }: Removals["claims"]) =>
  bytesOf(JSON.stringify(["veynode-next-removed-1", account, serial, ids]));

/** The device `id` belongs to the account, says its root key. */
export async function certify(
  root: string,
  { account, id, kind, controlled }: Pick<Certificate["claims"], "account" | "id" | "kind" | "controlled">,
  now = Date.now(),
): Promise<Certificate> {
  const until = now + (controlled ? CONTROLLED_MS : LASTS_MS);
  const claims = { account, id, kind, from: now - EARLIER_MS, until, ...(controlled && { controlled }) };
  return { claims, signature: await sign(root, certificateWords(claims)) };
}

/** `root`: the public one. */
export type Trust = { account: string; root: string };

export async function isCertified({ account, root }: Trust, { claims, signature }: Certificate, now = Date.now()) {
  if (claims.account !== account || now < claims.from || now >= claims.until) return false;
  return await verify(root, signature, certificateWords(claims));
}

export async function signRemovals(root: string, claims: Removals["claims"]): Promise<Removals> {
  return { claims, signature: await sign(root, removalWords(claims)) };
}

export const isSigned = async ({ account, root }: Trust, { claims, signature }: Removals): Promise<boolean> =>
  claims.account === account && (await verify(root, signature, removalWords(claims)));

/** Whether this is the private half of that key. */
export async function isRoot(root: string, publicKey: string): Promise<boolean> {
  const word = bytesOf("veynode-root-fits");
  return await verify(publicKey, await sign(root, word).catch(() => ""), word);
}

/** What the root key signs for the gateway, when one of its copies there is replaced. The same words as before. */
export const wordsOfCopy = (wrapped: string) => bytesOf(`veynode-wrapped-root-v1\n${wrapped}`);
export const wordsOfRecoveryCopy = (account: string, previous: string, wrapped: string) =>
  bytesOf(["veynode-recovery-root-v2", account, previous, wrapped].join("\n"));
/** And for a new password without the one before. `previous`: the copy it replaces, so that this is good only once. */
export const wordsOfPassword = async (account: string, previous: string, wrapped: string, authKey: string) => {
  const digest = toBase64Url(await hashOf(bytesOf(authKey)));
  return bytesOf(["veynode-password-reset-v1", account, previous, wrapped, digest].join("\n"));
};
