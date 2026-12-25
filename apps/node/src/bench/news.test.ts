import { expect, jest, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { readFile } from "./file";
import { news } from "./news";

const pass = async (seconds: number) => {
  for (let i = 0; i < seconds; i++) {
    for (let turns = 0; turns < 5; turns++) await Promise.resolve();
    jest.advanceTimersByTime(1000);
    for (let turns = 0; turns < 5; turns++) await Promise.resolve();
  }
};

test("an answer waits until there is news, nobody waits for it, or it has been long", async () => {
  jest.useFakeTimers();
  try {
    let found: { version: string } | null = null;
    let isHere = true;
    let looks = 0;
    const ask = () =>
      news({
        look: async () => {
          looks++;
          return found;
        },
        isWanted: () => isHere,
        where: async () => ({ folders: [] }),
        follows: "quiet",
        known: "old",
      });
    const answer = ask();
    await pass(5);
    found = { version: "news" };
    await pass(3);
    expect(await answer).toEqual({ version: "news" });
    expect(looks).toBeLessThan(6);

    found = null;
    const quiet = ask();
    await pass(40);
    expect(await quiet).toBeNull();

    const left = ask();
    await pass(1);
    isHere = false;
    await pass(3);
    expect(await left).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});

test("what changes without end is looked at with rests, also from one question to the next", async () => {
  jest.useFakeTimers();
  try {
    let looks = 0;
    const ask = (follows: string, known?: string) =>
      news({
        // Each takes a second, and finds something.
        look: async () => {
          jest.setSystemTime(Date.now() + 1000);
          return { version: String(++looks) };
        },
        isWanted: () => true,
        where: async () => ({ folders: [] }),
        follows,
        known,
      });
    expect(await ask("log", "0")).toEqual({ version: "1" });
    const next = ask("log", "1");
    await pass(3);
    expect(looks).toBe(1);
    // Others do not wait for that, nor does a page that has nothing yet or an older version.
    expect(await ask("other", "1")).toEqual({ version: "2" });
    expect(await ask("log")).toEqual({ version: "3" });
    expect(await ask("log", "0")).toEqual({ version: "4" });
    await pass(2);
    expect(await next).toEqual({ version: "5" });
  } finally {
    jest.useRealTimers();
  }
});

// The longest a test may take is shorter than until it is looked again anyway.
test("a change in a folder is heard, by all who ask", async () => {
  const folder = mkdtempSync(join(tmpdir(), "news-"));
  try {
    const path = join(folder, "a.txt");
    writeFileSync(path, "1");
    const known = (await readFile(path))!.version;
    let looks = 0;
    const answers = Array.from({ length: 5 }, () =>
      news({
        look: () => {
          looks++;
          return readFile(path, known);
        },
        isWanted: () => true,
        where: async () => ({ folders: [folder] }),
        follows: path,
        known,
      }),
    );
    // Then all of them wait.
    while (looks < 10) await Bun.sleep(1);
    writeFileSync(path, "22");
    for (const answer of await Promise.all(answers)) expect(answer).toMatchObject({ text: "22" });
  } finally {
    rmSync(folder, { recursive: true });
  }
}, 5000);
