import { expect, test } from "bun:test";
import type { GitBlock } from "../git";

import { withBlocks } from "./blocks";

const some = (before: string, after: string, blocks: GitBlock[]) =>
  withBlocks(Buffer.from(before), Buffer.from(after), blocks).toString();

test("only the chosen changes are in the file, wherever they are", () => {
  const before = "1\n2\n3\n4\n5\n";
  const after = "0\n1\n2\n4\nfive\nsix\n";
  const added: GitBlock = { old: [0, 0], new: [0, 1] };
  const gone: GitBlock = { old: [2, 3], new: [3, 3] };
  const changed: GitBlock = { old: [4, 5], new: [4, 6] };
  expect(some(before, after, [])).toBe(before);
  expect(some(before, after, [added])).toBe("0\n1\n2\n3\n4\n5\n");
  expect(some(before, after, [gone])).toBe("1\n2\n4\n5\n");
  expect(some(before, after, [changed])).toBe("1\n2\n3\n4\nfive\nsix\n");
  expect(some(before, after, [added, gone, changed])).toBe(after);
});

test("a last line without an end gets one when others follow it", () => {
  expect(some("a\nb", "A\nb\nc", [{ old: [2, 2], new: [2, 3] }])).toBe("a\nb\nc");
  expect(some("a\r\nb", "A\r\nb\r\nc", [{ old: [2, 2], new: [2, 3] }])).toBe("a\r\nb\r\nc");
  expect(some("a\nb\n", "A\nB", [{ old: [0, 1], new: [0, 1] }])).toBe("A\nb\n");
});

test("what is no UTF-8 stays as it is, and lines that are not there are refused", () => {
  const before = Buffer.from([0xe9, 10, 0xe8, 10]);
  const after = Buffer.from([0xea, 10, 0xe8, 10, 0xff, 10]);
  expect([...withBlocks(before, after, [{ old: [0, 1], new: [0, 1] }])]).toEqual([0xea, 10, 0xe8, 10]);
  for (const block of [
    { old: [0, 9], new: [0, 1] },
    { old: [0, 1], new: [0, 9] },
    { old: [2, 1], new: [0, 1] },
  ] satisfies GitBlock[])
    expect(() => withBlocks(before, after, [block])).toThrow("not in the file");
});
