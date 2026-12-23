import { expect, test } from "bun:test";

import { ask, type Asking, commitTo, createNonce, numberOf } from "./ask";
import type { Stream } from "./connection";

const [browser, computer] = [`${"B".repeat(42)}A`, `${"C".repeat(42)}A`];
const [own, theirs] = [`${"x".repeat(21)}A`, `${"y".repeat(21)}A`];

/** A computer that says these one after another. */
async function asked(asking: Asking, ...says: object[]): Promise<{ sent: unknown[]; heard: string[] }> {
  const sent: unknown[] = [];
  const heard: string[] = [];
  const stream: Stream = {
    send: (data) => void sent.push(JSON.parse(String(data))),
    close: () => heard.push("closed"),
    onMessage: () => {},
    onClose: () => {},
  };
  await ask(
    stream,
    { browser, computer, asking },
    { number: (one) => heard.push(one), said: (one) => heard.push(one) },
  );
  for (const one of says) await (stream.onMessage as (data: string) => unknown)(JSON.stringify(one));
  return { sent, heard };
}

test("both make the same number of the same words, in every version", async () => {
  expect(await commitTo(browser, computer, own)).toBe("lCcupWEkuxRTG3gRF8xhdh0exXTlMaz9e7P1wV6Qd4o");
  expect(await numberOf(browser, computer, own, theirs)).toBe("301561");
});

test("a browser binds itself first, and takes no second nonce once it has shown its own", async () => {
  const asking: Asking = { nonce: own };
  const { sent, heard } = await asked(asking, { nonce: theirs }, { nonce: createNonce() });
  expect(sent).toEqual([{ commit: await commitTo(browser, computer, own) }, { nonce: own }]);
  expect(heard).toEqual(["301561", "gone"]);
  // Over a new connection it goes on with the same number, and with no other.
  expect((await asked(asking, { nonce: theirs }, { said: "allowed" })).heard).toEqual(["301561", "allowed"]);
  expect((await asked(asking, { nonce: createNonce() })).heard).toEqual(["gone"]);
});
