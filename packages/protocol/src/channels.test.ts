import { expect, test } from "bun:test";

import { packFrame, packOutput, readFrame, readOutput } from "./channels";

test("a terminal's output comes through a channel as it was", () => {
  const output = { position: 2 ** 52 + 1, cols: 120, rows: 40, answers: true, bytes: new Uint8Array([0, 27, 255]) };
  // As a socket gives it: somewhere in a larger buffer.
  const arrived = new Uint8Array([9, ...packFrame(4_000_000_000, packOutput(output))]).subarray(1);
  const { channel, payload } = readFrame(arrived);
  expect(channel).toBe(4_000_000_000);
  expect(readOutput(payload)).toEqual(output);
});
