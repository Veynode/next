import { createIdentity } from "@veynode/crypto";
import type { SignedIn } from "@veynode/link";
import { RelayEnd } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { RelayLine } from "./relay-line";

test("a computer hears on its line, takes calls, and says that it is there when the relay does not know it", async () => {
  const lines: Bun.ServerWebSocket<URLSearchParams>[] = [];
  let opened = Promise.withResolvers<void>();
  using relay = Bun.serve<URLSearchParams>({
    port: 0,
    fetch: (request, server) =>
      server.upgrade(request, { data: new URL(request.url).searchParams }) ? undefined : new Response(),
    websocket: {
      open: (socket) => {
        const answer = socket.data.get("answer");
        if (answer !== null) return void socket.send(`you answered ${answer}`);
        lines.push(socket);
        const directory = { devices: [], removals: null, passkeys: [] };
        for (const news of ["{", '{"later":1}', JSON.stringify({ directory }), '{"call":"c-1"}']) socket.send(news);
        opened.resolve();
      },
      message: () => {},
    },
  });
  const signedIn = async (account: string) =>
    ({ gateway: `http://127.0.0.1:${relay.port}`, account, identity: await createIdentity() }) as SignedIn;
  const called = Promise.withResolvers<string>();
  const confirmed = Promise.withResolvers<void>();
  let heard = 0;
  const ups: boolean[] = [];
  const line = new RelayLine({
    onCall: (socket) => (socket.onmessage = ({ data }) => called.resolve(String(data))),
    onDirectory: () => heard++,
    confirm: confirmed.resolve,
    onUp: (isUp) => ups.push(isUp),
  });
  const ann = await signedIn("ann");
  line.keep(ann);
  expect(await called.promise).toBe("you answered c-1");
  expect(heard).toBe(1);
  // As after news of the devices: it has a line already.
  line.keep({ ...ann });
  lines[0]!.close(RelayEnd.signedOut);
  await confirmed.promise;
  expect(ups).toEqual([false]);

  opened = Promise.withResolvers();
  line.keep(await signedIn("bob"));
  await opened.promise;
  line.keep(undefined);
  expect(lines.map(({ data }) => data.get("account"))).toEqual(["ann", "bob"]);
});
