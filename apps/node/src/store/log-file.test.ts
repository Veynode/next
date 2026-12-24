import type { SessionEvent } from "@veynode/protocol";
import { afterEach, beforeEach, expect, jest, spyOn, test } from "bun:test";
import { appendFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LogFile } from "./log-file";

let home: string;
let path: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "veynode-log-"));
  path = join(home, "events.jsonl");
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const entry = (seq: number, message = ""): SessionEvent => ({ seq, at: 0, type: "error", message });
/** The log as it is on the disk, and the numbers of what it found there. */
const open = () => {
  const found: number[] = [];
  return { log: new LogFile(path, ({ seq }) => found.push(seq)), found };
};
const write = (log: LogFile, ...entries: SessionEvent[]) => {
  for (const one of entries) {
    log.add(one);
    log.write();
  }
};
const seqs = (log: LogFile, count: number) => [...log.read([...Array(count).keys()])].map(({ seq }) => seq);

test("the entry after a line that was cut short is read", () => {
  write(open().log, entry(1));
  appendFileSync(path, '{"seq":2,"at":');
  const { log, found } = open();
  write(log, entry(3), entry(4));
  expect(found).toEqual([1]);
  expect(seqs(log, 3)).toEqual([1, 3, 4]);
  const again = open();
  expect(again.found).toEqual([1, 3, 4]);
  expect(seqs(again.log, 3)).toEqual([1, 3, 4]);
});

test("the pieces of a text are written together, and what ends them at once", () => {
  jest.useFakeTimers();
  try {
    const { log } = open();
    const say = (seq: number) => {
      log.add(entry(seq));
      log.writeSoon();
    };
    say(1);
    say(2);
    expect(open().found).toEqual([]);
    expect(seqs(log, 2)).toEqual([1, 2]);
    jest.advanceTimersByTime(1000);
    expect(open().found).toEqual([1, 2]);
    say(3);
    write(log, entry(4));
    expect(open().found).toEqual([1, 2, 3, 4]);
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});

test("what cannot be written is known all the same, and written once that is possible again", () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  const { log } = open();
  write(log, entry(1));
  // A folder in its place takes nothing, as a full disk.
  renameSync(path, `${path}.away`);
  mkdirSync(path);
  write(log, entry(2), entry(3));
  expect(warn).toHaveBeenCalledTimes(1);
  expect(log.isWritten).toBe(false);
  // Nobody may let go of it now.
  expect(log.isCurrent).toBe(true);
  rmSync(path, { recursive: true });
  renameSync(`${path}.away`, path);
  expect(seqs(log, 3)).toEqual([1, 2, 3]);
  // The second was there in part.
  appendFileSync(path, `${JSON.stringify(entry(2))}\n{"seq":3,`);
  write(log, entry(4));
  expect(log.isWritten).toBe(true);
  expect(seqs(log, 4)).toEqual([1, 2, 3, 4]);
  expect(open().found).toEqual([1, 2, 3, 4]);
  warn.mockRestore();
});

test("each entry is found where it is, also a long one and what comes after it", () => {
  const { log } = open();
  // Longer than what is read at once, and no character ends where that does.
  const entries = [
    entry(1, "a"),
    entry(2, "漢".repeat(900_000)),
    entry(3, "é"),
    entry(4, "漢".repeat(30_000)),
    entry(5),
  ];
  for (const one of entries) log.add(one);
  log.write();
  for (const one of [log, open().log]) {
    expect([...one.read([4, 1, 2, 0, 3])]).toEqual([4, 1, 2, 0, 3].map((i) => entries[i]!));
    expect(Bun.deepEquals([...one.read([...entries.keys()])], entries)).toBe(true);
  }
});

test("it says when somebody else wrote in the file", () => {
  const { log } = open();
  expect(log.isCurrent).toBe(true);
  write(log, entry(1), entry(2));
  expect(log.isCurrent).toBe(true);
  writeFileSync(path, `${JSON.stringify(entry(1))}\n`);
  expect(log.isCurrent).toBe(false);
});
