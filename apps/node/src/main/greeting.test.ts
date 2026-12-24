import { expect, test } from "bun:test";

import { besidePicture } from "./greeting";

const plain = (text: string) => Bun.stripANSI(text).split("\n");

test("words that fit are beside the picture, and longer ones whole under it", () => {
  const words = `Veynode runs: http://127.0.0.1:11421/#key=${"k".repeat(43)}\nCtrl+C ends it`;
  expect(plain(besidePicture(words, 80)).slice(-2)).toEqual(words.split("\n"));
  const wide = plain(besidePicture(words, 120));
  expect(wide.find((line) => line.includes("#key="))).toMatch(/[▀▄] +Veynode runs: \S+k$/);
  expect(Math.max(...wide.map((line) => line.length))).toBeLessThanOrEqual(120);
});

test("where not even the picture fits there are only the words", () => {
  expect(besidePicture("Veynode runs", 15)).toBe("Veynode runs");
});
