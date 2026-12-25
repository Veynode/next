import { expect, test } from "bun:test"

import { byEnd, inOrder, movedTo, nested, readOrder, reordered } from "./order"

test("what was never placed comes first, and what is gone leaves no gap", () => {
  expect(inOrder(["new", "a", "b", "c"], ["c", "gone", "a", "b"])).toEqual(["new", "c", "a", "b"])
  expect(inOrder(["b", "a"], [])).toEqual(["b", "a"])
})

test("the chat that was done last comes first, also before those the person has placed", () => {
  const ends = new Map([
    ["a", 1],
    ["b", 3],
    ["c", 2],
  ])
  expect(byEnd(ends)).toEqual(["b", "c", "a"])
  const placed = { at: 3, ids: ["a", "b", "c"] }
  expect(byEnd(ends, placed)).toEqual(["a", "b", "c"])
  expect(byEnd(new Map([...ends, ["c", 4]]), placed)).toEqual(["c", "a", "b"])
})

test("the folders of a computer that is away keep their place when others are moved", () => {
  expect(reordered(["a", "away", "away too", "b"], ["b", "a"])).toEqual(["b", "a", "away", "away too"])
  expect(reordered(["away", "a", "b"], ["b", "a"])).toEqual(["away", "b", "a"])
})

test("one that is moved beyond an end is at it, and one that stays changes nothing", () => {
  const ids = ["a", "b", "c"]
  expect(movedTo(ids, "a", 1)).toEqual(["b", "a", "c"])
  expect([movedTo(ids, "a", 9), movedTo(ids, "c", -4)]).toEqual([
    ["b", "c", "a"],
    ["c", "a", "b"],
  ])
  expect([movedTo(ids, "c", 9), movedTo(ids, "gone", 1)].every((same) => same === ids)).toBe(true)
})

test("a chat is moved with those it began, and these only among themselves", () => {
  const under = new Map([
    ["a1", "a"],
    ["a2", "a"],
  ])
  const ids = nested(["a2", "b", "a", "c", "a1"], under)
  expect(ids).toEqual(["b", "a", "a2", "a1", "c"])
  // Not past its own.
  expect([2, 3].every((place) => movedTo(ids, "a", place, under) === ids)).toBe(true)
  expect(movedTo(ids, "a", 4, under)).toEqual(["b", "c", "a", "a2", "a1"])
  expect(movedTo(ids, "c", 2, under)).toEqual(["b", "a", "a2", "a1", "c"])
  expect(movedTo(ids, "c", 1, under)).toEqual(["b", "c", "a", "a2", "a1"])
  expect(movedTo(ids, "a1", 0, under)).toEqual(["b", "a", "a1", "a2", "c"])
})

test("an order that cannot be read is none", () => {
  expect(readOrder(null)).toEqual({ folders: [], chats: {} })
  expect(readOrder({ folders: "a", chats: { a: { at: 2, ids: ["x", 1] }, b: null, older: ["x"] } })).toEqual({
    folders: [],
    chats: { a: { at: 2, ids: ["x"] } },
  })
})
