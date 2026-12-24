import { expect, test } from "bun:test";

import { nearWire } from "./near-wire";

test("a wire is full while much waits in its socket, and nobody waits for one that was closed", async () => {
  let ahead = 0;
  const wire = nearWire({ send: (data) => void (ahead += data.length), close: () => {} }, () => ahead);
  expect(wire.room!()).toBeUndefined();
  wire.send(new Uint8Array(1_000_000));
  const room = wire.room!();
  expect(room).toBeDefined();
  ahead = 0;
  await room;
  wire.send(new Uint8Array(1_000_000));
  const never = wire.room!();
  expect(never).toBeDefined();
  wire.close();
  await never;
});
