import { expect, test } from "bun:test";

import { Hidden, HiddenInPieces } from "./hidden";

test("a secret is taken out wherever it is said, and nothing else is", () => {
  const hidden = new Hidden();
  const said = { a: ["x"], b: null, c: 1 };
  expect(hidden.clean(said)).toBe(said);
  hidden.add('made"up\\one');
  hidden.add("aab1");
  // One that is as short as a word is everywhere.
  hidden.add("one");
  expect(hidden.clean('made"up\\one made"up\\two one')).toBe('[hidden] made"up\\two one');
  expect(hidden.clean("aaab1aab1, aab")).toBe("a[hidden][hidden], aab");
  expect(hidden.clean("aab")).toBe("aab");
  const answer = { content: [{ text: JSON.stringify({ key: 'made"up\\one' }) }], ok: true, exit: null };
  expect(hidden.clean(answer)).toEqual({ content: [{ text: '{"key":"[hidden]"}' }], ok: true, exit: null });
  // It is a word that says what something is, too.
  hidden.add("diff");
  expect(hidden.clean({ type: "diff", path: "/diff/a", text: "a diff", rawInput: { type: "diff" } })).toEqual({
    type: "diff",
    path: "/diff/a",
    text: "a [hidden]",
    rawInput: { type: "[hidden]" },
  });
  const long = "ab\n".repeat(200_000);
  expect(hidden.clean(`${long}aab1${long}`)).toBe(`${long}[hidden]${long}`);
});

test("a secret that comes in pieces is taken out, and only what may be its beginning is held back", () => {
  const hidden = new Hidden();
  hidden.add("hunter2-secret");
  hidden.add("hunter2-secret-token");
  const text = new HiddenInPieces(hidden);
  const told = ["Set hun", "gry to hunter2-s", "ecret", ", or hunter2-secret-to", "ken. ", "Done"].map((piece) =>
    text.add(piece),
  );
  expect(told.join("") + text.rest()).toBe("Set hungry to [hidden], or [hidden]. Done");
  expect(told.slice(0, 3)).toEqual(["Set ", "hungry to ", ""]);
  // It paused in the middle: what was let go is told, and what comes after it is not.
  expect(text.add(" hunter2-s") + text.rest()).toBe(" hunter2-s");
  expect(text.add("ecret-tok") + text.add("en!") + text.rest()).toBe("[hidden]!");
  for (const letter of "😀 hunter2-secret") expect(text.add(letter)).not.toMatch(/hu|[\uD800-\uDBFF]$/);
  expect(text.rest()).toBe("[hidden]");
});
