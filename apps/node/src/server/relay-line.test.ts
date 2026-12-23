import { createIdentity } from "@veynode/crypto";
import { RelayEnd } from "@veynode/protocol";
import { expect, test } from "bun:test";

import { RelayLine } from "./relay-line";

test("a computer hears of calls on its line, takes them, and says when the relay does not know it", async () => {
  const lines: Bun.ServerWebSocket<string | null>[] = [];
  using relay = Bun.serve<string | null>({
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
