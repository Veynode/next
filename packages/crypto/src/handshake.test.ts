import { expect, test } from "bun:test";

import { answerHandshake, startHandshake } from "./handshake";
import { createIdentity } from "./keys";

const bytes = (text: string) => new TextEncoder().encode(text);
const text = (plain: Uint8Array) => new TextDecoder().decode(plain);
const [here, there, stranger] = await Promise.all([createIdentity(), createIdentity(), createIdentity()]);

async function connected() {
  const { hello, finish } = await startHandshake(here, there.publicKey);
  const { reply, session, from } = await answerHandshake(there, hello, () => true);
  return { from, mine: await finish(reply), theirs: session };
}

test("two computers read what each other seals, and know who it is", async () => {
  const { from, mine, theirs } = await connected();
  expect(from).toBe(here.publicKey);
  expect(text(await theirs.open(await mine.seal(bytes("ls"))))).toBe("ls");
  expect(text(await mine.open(await theirs.seal(bytes("README.md"))))).toBe("README.md");
});

test("a frame that is repeated, left out, changed or sent back does not open", async () => {
  const repeated = await connected();
  const frame = await repeated.mine.seal(bytes("rm"));
  await repeated.theirs.open(frame);
  await expect(repeated.theirs.open(frame)).rejects.toThrow();

  const missing = await connected();
  await missing.mine.seal(bytes("one"));
  await expect(missing.theirs.open(await missing.mine.seal(bytes("two")))).rejects.toThrow();

  const changed = await connected();
  const altered = await changed.mine.seal(bytes("ls"));
  altered[0]! ^= 1;
  await expect(changed.theirs.open(altered)).rejects.toThrow();

  const returned = await connected();
  await expect(returned.mine.open(await returned.mine.seal(bytes("ls")))).rejects.toThrow();
});

test("nobody stands in for a computer", async () => {
  const { hello, finish } = await startHandshake(here, there.publicKey);
  await expect(answerHandshake(there, hello, (from) => from === stranger.publicKey)).rejects.toThrow("not known here");
  // Another computer cannot answer, whatever it changes.
  await expect(answerHandshake(stranger, hello, () => true)).rejects.toThrow("another computer");
  await expect(answerHandshake(stranger, { ...hello, to: stranger.publicKey }, () => true)).rejects.toThrow(
    "signature",
  );
  const { hello: own } = await startHandshake(here, stranger.publicKey);
  const { reply } = await answerHandshake(stranger, own, () => true);
  await expect(finish(reply)).rejects.toThrow("another computer");
  // Nor can one put its own key into what another has signed.
  const { hello: other } = await startHandshake(stranger, there.publicKey);
  await expect(answerHandshake(there, { ...hello, ephemeral: other.ephemeral }, () => true)).rejects.toThrow(
    "signature",
  );
});
