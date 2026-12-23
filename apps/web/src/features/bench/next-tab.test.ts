import { expect, test } from "bun:test"

import { nextTab, placeAmongAll, placeAmongOwn } from "./next-tab"

test("the tab to the right comes to the front, or the last one", () => {
  expect(nextTab(["a", "b", "c"], "a", ["b"])).toBe("a")
  expect(nextTab(["a", "b", "c"], "a", ["a", "b"])).toBe("c")
  expect(nextTab(["a", "b", "c"], "c", ["c"])).toBe("b")
  expect(nextTab(["a"], "a", ["a"])).toBeUndefined()
})

test("a tab is dropped before the same one, whatever is not shown between them", () => {
  const [all, shown] = [
    ["a", "hidden", "b", "c"],
    ["a", "b", "c"],
  ]
  expect(placeAmongAll(all, shown, "c", 1)).toBe(2)
  expect(placeAmongAll(all, shown, "c", 0)).toBe(0)
  expect(placeAmongAll(all, shown, "a", 2)).toBe(3)
  expect(placeAmongAll(shown, shown, "a", 1)).toBe(1)
})

test("a tab that is dropped among those of another computer goes to that end of its own", () => {
  const strip = ["a", "b", "x", "y"]
  expect(placeAmongOwn(strip, ["a", "b"], "a", 1)).toBe(1)
  expect(placeAmongOwn(strip, ["a", "b"], "a", 3)).toBe(1)
  expect(placeAmongOwn(strip, ["x", "y"], "y", 0)).toBe(0)
  expect(placeAmongOwn(strip, ["x", "y"], "y", 2)).toBe(0)
})
