import { createIdentity } from "@veynode/crypto";
import { RelayEnd } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { Pulse, RelayLine } from "./relay-line";

test("a computer hears of calls on its line, takes them, and says when the relay does not know it", async () => {
  const lines: Bun.ServerWebSocket<string | null>[] = [];
  using relay = Bun.serve<string | null>({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request, server) => {
      const answer = new URL(request.url).searchParams.get("answer");
      return server.upgrade(request, { data: answer }) ? undefined : new Response();
    },
    websocket: {
      open: (socket) => {
        if (socket.data !== null) return void socket.send(`you answered ${socket.data}`);
        lines.push(socket);
        for (const news of ["{", '{"later":1}', '{"devices":["a"]}', '{"call":"c-1"}']) socket.send(news);
      },
      message: () => {},
    },
  });
  const identity = createIdentity();
  const called = Promise.withResolvers<string>();
  const signedOut = Promise.withResolvers<void>();
  const heard: string[][] = [];
  const line = new RelayLine({
    service: `http://127.0.0.1:${relay.port}`,
    identity: () => identity,
    onCall: (socket) => (socket.onmessage = ({ data }) => called.resolve(String(data))),
    onDevices: (devices) => heard.push(devices),
    onSignedOut: signedOut.resolve,
  });
  line.keep(true);
  expect(await called.promise).toBe("you answered c-1");
  expect(heard).toEqual([["a"]]);
  lines[0]!.close(RelayEnd.signedOut);
  await signedOut.promise;
  line.keep(false);
  expect(lines).toHaveLength(1);
});

test("the relay is pinged however much is heard, and a line is lost when it is quiet or the computer slept", () => {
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
});
