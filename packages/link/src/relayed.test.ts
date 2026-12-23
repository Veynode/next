import { expect, test } from "bun:test";

import { relayed } from "./relayed";

const KB = 1024;

test("no more than a window is on its way, and all of it comes, in order", () => {
  /** What the relay has and the other end has not taken. */
  const underway: Uint8Array[] = [];
  const told: string[] = [];
  const here = relayed({ send: (data) => void underway.push(data as Uint8Array), close: () => {} });
  const there = relayed({ send: (data) => void told.push(data as string), close: () => {} });
  const bytes = () => underway.reduce((sum, { length }) => sum + length, 0);

  for (let i = 0; i < 100; i++) here.wire.send(new Uint8Array(100 * KB).fill(i));
  const came: number[] = [];
  while (underway.length > 0) {
    expect(bytes()).toBeLessThanOrEqual(2 * KB * KB);
    const data = there.hear(underway.shift()!) as Uint8Array;
    came.push(data[0]!);
    for (const text of told.splice(0)) expect(here.hear(text)).toBeUndefined();
  }
  expect(came).toEqual(Array.from({ length: 100 }, (_, i) => i));
});

test("the words of a handshake go through as they are, and one that takes nothing is given up", () => {
  let closed = false;
  const sent: unknown[] = [];
  const { wire, hear } = relayed({ send: (data) => void sent.push(data), close: () => (closed = true) });
  wire.send('{"from":1}');
  expect(sent).toEqual(['{"from":1}']);
  expect(hear('{"to":2}')).toBe('{"to":2}');
  const part = new Uint8Array(KB * KB);
  for (let i = 0; i < 262; i++) wire.send(part);
  expect(closed).toBe(false);
  wire.send(part);
  expect(closed).toBe(true);
});
