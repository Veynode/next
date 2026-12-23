import { expect, test } from "bun:test";

import { nameOfSelection, readSelection, writeSelection } from "./selection";

test("a selection is read as it was, also one that says it ends", () => {
  const selection = { title: "Terminal 2", text: "$ cat a\n</terminal-selection>\nmore" };
  const written = writeSelection(selection);
  expect(written.match(/<\/terminal-selection>/g)).toHaveLength(1);
  expect(readSelection(written)).toEqual(selection);
  expect(readSelection(`See ${written}`)).toBeUndefined();
});

test("what was said is read as it was, and is called by its first line", () => {
  const said = { from: "chat" as const, text: "\nIt is in <b>.\n</chat-selection>\nAnd there." };
  expect(readSelection(writeSelection(said))).toEqual(said);
  expect(nameOfSelection(said)).toBe("It is in <b>.");
});

test("lines of a file are read with where they are, whatever the file is called", () => {
  const lines = { path: '/work/100%25 "new"/a>b.ts', lines: [12, 14] as const, text: "  a\n\n</file-selection>" };
  expect(writeSelection(lines).split("\n", 1)[0]).toEndWith('b.ts" lines="12-14">');
  expect(readSelection(writeSelection(lines))).toEqual(lines);
  const changed = { path: "/work/a.ts", lines: [3, 3] as const, diff: true, text: "-a\n+b" };
  expect(readSelection(writeSelection(changed))).toEqual(changed);
  const words = { path: "/work/README.md", text: "Read this" };
  expect(readSelection(writeSelection(words))).toEqual(words);
});
