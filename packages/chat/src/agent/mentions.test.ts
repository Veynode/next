import { expect, test } from "bun:test"

import { mentionsIn } from "./mentions"

const found = (text: string, ...names: string[]) =>
  mentionsIn(
    text,
    names.map((name) => ({ name })),
  ).map(({ from, to }) => text.slice(from, to))

test("names and paths are found where they stand, and what only looks like one is not", () => {
  expect(found("See @src/a.ts, @fix the header and @Terminal 2.", "Terminal", "Terminal 2", "Fix the header")).toEqual([
    "@src/a.ts",
    "@fix the header",
    "@Terminal 2",
  ])
  expect(found('Move @"my notes/a b.md" to @docs/ or @package.json')).toEqual([
    '@"my notes/a b.md"',
    "@docs/",
    "@package.json",
  ])
  expect(found("Use @veynode/ui, ask @jayden or a@b.ts, @Terminal")).toEqual([])
})
