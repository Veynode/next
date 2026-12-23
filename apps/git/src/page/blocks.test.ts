import { fileDiff } from "@veynode/ui"
import { expect, test } from "bun:test"

import type { GitFile } from "../git"
import { blocksOf, choose, chooseFile, partOf } from "./blocks"

const oldText = "1\n2\n3\n4\n5\n"
const newText = "0\n1\ntwo\n3\n4\n"
const blocks = blocksOf(fileDiff(oldText, newText).lines)
const file: GitFile = { path: "a", kind: "changed", lines: null, version: "v" }
const none = { left: new Set<string>(), leftBlocks: new Map<string, string[]>() }

test("each change says which lines it takes the place of", () => {
  expect(blocks.map(({ old, new: now }) => [old, now])).toEqual([
    [
      [0, 0],
      [0, 1],
    ],
    [
      [1, 2],
      [2, 3],
    ],
    [
      [4, 5],
      [5, 5],
    ],
  ])
})

test("a change stays out while the file changes elsewhere, also when another one is the same", () => {
  const twice = blocksOf(fileDiff("a\nb\n", "x\na\nx\nb\n").lines)
  const { leftBlocks } = choose(none, "a", twice, 1, false)
  const part = partOf(file, { oldText: "a\nb\n", newText: "x\na\nx\nb\nnew\n" }, leftBlocks.get("a")!)
  expect(part).toEqual({
    path: "a",
    version: "v",
    blocks: [
      { old: [0, 0], new: [0, 1] },
      { old: [2, 2], new: [4, 5] },
    ],
  })
})

test("a file of which every change is left out is left out, and one of which none is goes in as a whole", () => {
  let now = choose(none, "a", blocks, 0, false)
  expect([now.left.size, now.leftBlocks.get("a")]).toEqual([0, [blocks[0]!.key]])
  now = choose(choose(now, "a", blocks, 1, false), "a", blocks, 2, false)
  expect([[...now.left], now.leftBlocks.size]).toEqual([["a"], 0])
  // One of a file that is left out: the others stay out.
  now = choose(now, "a", blocks, 1, true)
  expect(now.leftBlocks.get("a")).toEqual([blocks[0]!.key, blocks[2]!.key])
  expect(chooseFile(now, "a", true)).toEqual(none)
  // Those that were left out are not there any more, or only those are.
  expect(partOf(file, { oldText: "a\n", newText: "b\n" }, [blocks[0]!.key])).toBe("all")
  expect(partOf(file, { oldText: "1\n", newText: "0\n1\n" }, [blocks[0]!.key])).toBeUndefined()
})
