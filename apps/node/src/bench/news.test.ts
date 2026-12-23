import { expect, jest, test } from "bun:test";

import { news } from "./news";

test("an answer waits until there is news, nobody waits for it, or it has been long", async () => {
  jest.useFakeTimers();
  try {
    let found: string | null = null;
    let isHere = true;
    let looks = 0;
    const ask = () =>
      news(
        async () => {
          looks++;
          return found;
        },
        () => isHere,
      );
    const pass = async (seconds: number) => {
      for (let i = 0; i < seconds; i++) {
        await Promise.resolve().then(() => {});
        jest.advanceTimersByTime(1000);
        await Promise.resolve().then(() => {});
      }
    };
    const answer = ask();
    await pass(5);
    found = "news";
    await pass(3);
    expect(await answer).toBe("news");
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
