import { createIdentity } from "@veynode/crypto";
import type { SignedIn } from "@veynode/link";
import { RelayEnd } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { Pulse, RelayLine } from "./relay-line";

test("a computer hears on its line, takes calls, and says that it is there when the relay does not know it", async () => {
  const lines: Bun.ServerWebSocket<URLSearchParams>[] = [];
  let opened = Promise.withResolvers<void>();
  const addresses: string[] = [];
  using relay = Bun.serve<URLSearchParams>({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request, server) => {
      const { search, searchParams } = new URL(request.url);
      addresses.push(search);
      const [protocol, words = ""] = request.headers.get("sec-websocket-protocol")?.split(", ") ?? [];
      const asked = protocol && new URLSearchParams(Buffer.from(words, "base64url").toString());
      const headers = protocol && { "sec-websocket-protocol": protocol };
      return server.upgrade(request, { data: asked || searchParams, ...(headers && { headers }) })
        ? undefined
        : new Response();
    },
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
  // The gateway of the one takes the ask in a header, that of the other is from before.
  const signedIn = async (account: string, directory: object) =>
    ({ gateway: `http://127.0.0.1:${relay.port}`, account, identity: await createIdentity(), directory }) as SignedIn;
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
  const ann = await signedIn("ann", { relayProtocol: true });
  line.keep(ann);
  expect(await called.promise).toBe("you answered c-1");
  expect(heard).toBe(1);
  // As after news of the devices: it has a line already.
  line.keep({ ...ann });
  lines[0]!.close(RelayEnd.signedOut);
  await confirmed.promise;
  expect(ups).toEqual([false]);

  opened = Promise.withResolvers();
  line.keep(await signedIn("bob", {}));
  await opened.promise;
  line.keep(undefined);
  expect(lines.map(({ data }) => data.get("account"))).toEqual(["ann", "bob"]);
  expect(addresses.map((address) => address.includes("proof="))).toEqual([false, false, true]);
});

test("the relay is pinged however much is heard, and a line is lost when it is quiet or the computer slept or moved", () => {
  const [start, time] = [1000, Date.UTC(2026, 0, 1)];
  const said = (pulse: Pulse, until: number, how: { hears?: boolean; clock?: number } = {}) => {
    const all: string[] = [];
    for (let at = 5000; at <= until; at += 5000) {
      if (how.hears) pulse.heard(start + at);
      const next = pulse.look(start + at, time + at + (how.clock ?? 0));
      if (next) all.push(`${next} ${at / 1000}`);
    }
    return all;
  };
  expect(said(new Pulse(start, time), 90_000, { hears: true })).toEqual(["ping 30", "ping 60", "ping 90"]);
  expect(said(new Pulse(start, time), 45_000)).toEqual(["ping 30", "lost 45"]);
  // Somebody set the clock back.
  expect(said(new Pulse(start, time), 30_000, { hears: true, clock: -600_000 })).toEqual(["ping 30"]);
  // It slept: the other clock stood still.
  expect(new Pulse(start, time).look(start + 5000, time + 3_600_000)).toBe("lost");
  // It is in another network. One that came beside it, as a VPN brings, ends nothing.
  const moves = new Pulse(start, time, ["10.0.0.2"]);
  expect(moves.look(start + 5000, time + 5000, ["10.0.0.2", "100.64.0.1"])).toBeUndefined();
  expect(moves.look(start + 10_000, time + 10_000, ["100.64.0.1"])).toBe("lost");
});
