import { expect, test } from "bun:test";

import { Hidden } from "./hidden";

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
