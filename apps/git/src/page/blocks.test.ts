import { fileDiff } from "@veynode/ui"
import { expect, test } from "bun:test"

import type { GitFile, GitStatus } from "../git"
import { blocksOf, choose, chooseFile, partOf, type Side, sidesOf, stillLeft, takesAll } from "./blocks"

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
  const { leftBlocks } = choose(none, "a", twice, { at: 1, into: false })
  const now = partOf(file, { oldText: "a\nb\n", newText: "x\na\nx\nb\nnew\n" }, leftBlocks.get("a")!)
  expect(now).toEqual({
    part: {
      path: "a",
      version: "v",
      blocks: [
        { old: [0, 0], new: [0, 1] },
        { old: [2, 2], new: [4, 5] },
      ],
    },
    gone: [],
  })
  // With one more of them nobody can tell which was left out.
  const more = { oldText: "a\nb\n", newText: "x\na\nx\nb\nx\n" }
  expect(partOf(file, more, leftBlocks.get("a")!).gone).toEqual([...leftBlocks.get("a")!])
})

test("a file of which every change is left out is left out, and one of which none is goes in as a whole", () => {
  let now = choose(none, "a", blocks, { at: 0, into: false })
  expect([now.left.size, now.leftBlocks.get("a")]).toEqual([0, [blocks[0]!.key]])
  now = choose(choose(now, "a", blocks, { at: 1, into: false }), "a", blocks, { at: 2, into: false })
  expect([[...now.left], now.leftBlocks.size]).toEqual([["a"], 0])
  // One of a file that is left out: the others stay out.
  now = choose(now, "a", blocks, { at: 1, into: true })
  expect(now.leftBlocks.get("a")).toEqual([blocks[0]!.key, blocks[2]!.key])
  expect(chooseFile(now, "a", true)).toEqual(none)
})

test("a line goes in without the others of its change, and stands where the one was that it is for", () => {
  const text = { oldText: "a\nb\nc\n", newText: "A\nB\nb2\nc\n" }
  const change = blocksOf(fileDiff(text.oldText, text.newText).lines)
  // -a -b +A +B +b2, without -a and +A.
  let now = choose(none, "a", change, { at: 0, line: 0, into: false })
  now = choose(now, "a", change, { at: 0, line: 2, into: false })
  const taken = (out = now.leftBlocks.get("a")!) => partOf(file, text, out).part?.blocks
  expect(taken()).toEqual([
    { old: [1, 2], new: [0, 0] },
    { old: [2, 2], new: [1, 2] },
    { old: [2, 2], new: [2, 3] },
  ])
  // Only them: A is where a was, before b.
  for (const line of [0, 2]) now = choose(now, "a", change, { at: 0, line, into: true })
  expect(now).toEqual(none)
  for (const line of [1, 3, 4]) now = choose(now, "a", change, { at: 0, line, into: false })
  expect(taken(now.leftBlocks.get("a"))).toEqual([
    { old: [0, 1], new: [0, 0] },
    { old: [1, 1], new: [0, 1] },
  ])
  for (const line of [0, 2]) now = choose(now, "a", change, { at: 0, line, into: false })
  expect([[...now.left], now.leftBlocks.size]).toEqual([["a"], 0])
})

test("a change that was left out and is another one now is told of, not taken along", () => {
  const { key } = blocks[0]!
  expect(partOf(file, { oldText: "1\n", newText: "0\n1\n" }, [key])).toEqual({ part: undefined, gone: [] })
  expect(partOf(file, { oldText: "1\n", newText: "zero\n1\n" }, [key]).gone).toEqual([key])
})

test("what is left out stays out while it is away or not listed, until there is another commit", () => {
  const status = (commit: string, files: string[], total = files.length) => {
    const uncommitted = { files: files.map((path) => ({ ...file, path })), total, added: 0, deleted: 0 }
    return { commit, uncommitted } as GitStatus
  }
  const out = { left: new Set(["z"]), leftBlocks: new Map([["b", ["+x\n"]]]) }
  const before = status("1", ["b", "z"])
  // An agent has stashed them; or a build has made more than are listed.
  expect(stillLeft(out, before, status("1", []))).toEqual(out)
  expect(stillLeft(out, before, status("2", ["a"], 400))).toEqual(out)
  expect(takesAll(out, status("2", ["a"], 400).uncommitted)).toBe(false)
  expect(stillLeft(out, before, status("2", ["a"]))).toEqual(none)
  expect(takesAll(out, status("1", ["a"]).uncommitted)).toBe(true)
})

test("a side is taken at each place where two versions differ, and of both ours is first", () => {
  const places = blocksOf(fileDiff("a\nours\nb\nmine\nc\n", "a\ntheirs\nb\nyours\nc\nmore\n").lines)
  const chosen: Side[] = ["both", "ours", "theirs"]
  expect(sidesOf(places, new Map(places.map(({ key }, i) => [key, chosen[i]!])))).toEqual([
    { old: [2, 2], new: [1, 2] },
    { old: [5, 5], new: [5, 6] },
  ])
})
