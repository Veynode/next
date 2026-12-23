import { expect, test } from "bun:test"

import {
  afterClosing,
  arrange,
  countOf,
  type Layout,
  isSplit,
  moveOver,
  readArrangement,
  resize,
  sideAt,
  splitOff,
  stacked,
} from "./split"

/** As it looks: | side by side, / one above the other, * in front. */
const look = (layout: Layout): string =>
  isSplit(layout)
    ? `(${layout.parts.map(look).join(layout.across ? " | " : " / ")})`
    : layout.tabs.map((id) => (id === layout.front ? `${id}*` : id)).join(" ")

const whole = arrange(undefined, ["a", "b", "c", "d"], "b")
/** Pane 0 has a, b and c; pane 1 has d. */
const two = splitOff(whole, "d", 0, "right")
const all = ["a", "b", "c", "d"]

test("a pane is split at any side, also one that is a part of a split", () => {
  expect(look(whole.layout)).toBe("a b* c d")
  expect(look(two.layout)).toBe("(a b* c | d*)")
  expect(look(splitOff(two, "c", 0, "bottom").layout)).toBe("((a b* / c*) | d*)")
  expect(look(splitOff(two, "a", 1, "top").layout)).toBe("(b* c | (a* / d*))")
  // The one it came from had nothing else.
  expect(look(splitOff(two, "d", 0, "top").layout)).toBe("(d* / a b* c)")
})

test("the only tab of a pane leaves a blank one behind", () => {
  expect(look(splitOff(two, "d", 1, "bottom", "blank").layout)).toBe("(a b* c | (blank* / d*))")
  expect(look(splitOff(two, "d", 1, "bottom").layout)).toBe("(a b* c | d*)")
})

test("a tab nobody has placed comes to the pane that was used last", () => {
  expect(look(arrange(two, [...all, "new"], "new").layout)).toBe("(a b* c | d new*)")
  expect(look(arrange({ ...two, used: 0 }, ["new", ...all], undefined).layout)).toBe("(new a b* c | d*)")
})

test("the address says which pane is used, and the others keep their front", () => {
  const now = arrange(two, all, "a")
  expect([look(now.layout), now.used]).toEqual(["(a* b c | d*)", 0])
  // It names one that is gone.
  expect(arrange(two, all, "gone")).toEqual(two)
})

test("a pane without tabs goes, whoever closed or moved the last one", () => {
  const three = splitOff(two, "c", 1, "bottom")
  expect(look(arrange(three, ["a", "b", "c"], undefined).layout)).toBe("(a b* | c*)")
  expect(look(moveOver(two, "d", 0).layout)).toBe("a b c d*")
  expect(arrange(two, [], undefined).layout).toMatchObject({ tabs: [] })
})

test("what a tab leaves behind shows the one to its right", () => {
  expect(look(moveOver(two, "b", 1).layout)).toBe("(a c* | d b*)")
  expect(look(afterClosing(two, ["b"]).layout)).toBe("(a b c* | d*)")
})

test("the room it needs is what stands beside each other, or nothing of that where it is stacked", () => {
  const three = splitOff(two, "c", 1, "bottom").layout
  expect([countOf(three, true), countOf(three, false)]).toEqual([2, 2])
  expect([countOf(stacked(three), true), countOf(stacked(three), false)]).toEqual([1, 3])
})

test("a line moves only the split it is in", () => {
  const three = resize(splitOff(two, "c", 1, "bottom").layout, [1], 0.3)
  expect(three).toMatchObject({ share: 0.5, parts: [{ id: 0 }, { share: 0.3 }] })
})

test("a tab splits at the edge it is nearest to, and not in the middle", () => {
  const box = { left: 100, top: 0, width: 600, height: 300 }
  const sides = ["left", "right", "top", "bottom"] as const
  expect(sideAt({ x: 120, y: 150 }, box, sides)).toBe("left")
  expect(sideAt({ x: 400, y: 280 }, box, sides)).toBe("bottom")
  expect(sideAt({ x: 400, y: 150 }, box, sides)).toBeUndefined()
  expect(sideAt({ x: 90, y: 150 }, box, sides)).toBeUndefined()
  // No room for two side by side.
  expect(sideAt({ x: 120, y: 80 }, box, ["top", "bottom"])).toBe("top")
})

test("what is saved comes back, and anything else is nothing", () => {
  expect(readArrangement(JSON.parse(JSON.stringify(two)))).toEqual(two)
  for (const other of [null, 3, [], { layout: { parts: [] }, used: 0 }, { tabs: [["a"], ["b"]], share: 0.5 }])
    expect(readArrangement(other)).toBeUndefined()
})
