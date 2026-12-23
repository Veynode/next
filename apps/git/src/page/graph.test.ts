import { expect, test } from "bun:test"

import { ancestorsOf, graphOf } from "./graph"

/** `c: a b` is a commit with its parents. Each row as `into|past|out` of the dot's lane. */
const draw = (...commits: string[]) =>
  graphOf(
    commits.map((said) => {
      const [hash = "", parents = ""] = said.split(":")
      return { hash, parents: parents.split(" ").filter(Boolean) }
    }),
  ).map(({ dot, ...lines }) => {
    const [into, past, out] = [lines.into, lines.past, lines.out].map((all) => all.map(({ lane }) => lane).join(""))
    return `${dot.lane}: ${into}|${past}|${out}`
  })

test("commits after each other are one line", () => {
  expect(draw("c: b", "b: a", "a:")).toEqual(["0: ||0", "0: 0||0", "0: 0||"])
})

test("a merge opens a line, which ends where the branch began", () => {
  expect(draw("m: b s", "s: a", "b: a", "a:")).toEqual(["0: ||01", "1: 1|0|1", "0: 0|1|0", "0: 01||"])
})

test("a second branch has a line of its own, and its place is free after it", () => {
  expect(draw("x: a", "y: a", "a: r", "z: r", "r:")).toEqual(["0: ||0", "1: |0|1", "0: 01||0", "1: |0|1", "0: 01||"])
})

test("a merge joins a line that already leads to its parent", () => {
  expect(draw("s: p", "m: b p", "b: p", "p:")).toEqual(["0: ||0", "1: |0|10", "1: 1|0|1", "0: 01||"])
})

test("a parent that came before its child, for a clock that was wrong, leaves no line open", () => {
  expect(draw("a:", "b: a", "c: b")).toEqual(["0: ||", "0: ||", "0: ||"])
})

test("a line keeps its color down to where it ends", () => {
  const rows = graphOf([
    { hash: "m", parents: ["b", "s"] },
    { hash: "s", parents: ["a"] },
    { hash: "b", parents: ["a"] },
  ])
  expect(rows[0]!.out.map(({ color }) => color)).toEqual([0, 1])
  expect(rows[1]!.dot.color).toBe(1)
  expect(rows[2]!.past).toEqual([{ lane: 1, color: 1 }])
})

test("what a branch has is known from its last commit", () => {
  const commits = [
    { hash: "s2", parents: ["s1"] },
    { hash: "m", parents: ["b", "c"] },
    { hash: "s1", parents: ["b"] },
    { hash: "c", parents: ["a"] },
    { hash: "b", parents: ["a"] },
  ]
  expect([...ancestorsOf("m", commits)].toSorted()).toEqual(["a", "b", "c", "m"])
})
