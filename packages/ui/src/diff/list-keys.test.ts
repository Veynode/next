import { expect, test } from "bun:test"

import { type Change, onReturn, onTab } from "./list-keys"

/** `|` is the caret, or two of them the ends of what is selected. */
function press(written: string, key: (text: string, from: number, to: number) => Change | undefined) {
  const [before = "", ...rest] = written.split("|")
  const text = before + rest.join("")
  const change = key(text, before.length, before.length + (rest.length > 1 ? rest[0]!.length : 0))
  if (!change) return undefined
  const now = text.slice(0, change.from) + change.insert + text.slice(change.to)
  const [from, to] = change.caret
  return from === to
    ? `${now.slice(0, from)}|${now.slice(from)}`
    : `${now.slice(0, from)}|${now.slice(from, to)}|${now.slice(to)}`
}

test("Return goes on with a list, and ends it in an empty point", () => {
  expect(press("- tea|", onReturn)).toBe("- tea\n- |")
  expect(press("a\n  9. te|a", onReturn)).toBe("a\n  9. te\n  10. |a")
  expect(press("- [x] done|", onReturn)).toBe("- [x] done\n- [ ] |")
  expect(press("- tea\n- |\nmore", onReturn)).toBe("- tea\n|\nmore")
  expect(press("|- tea", onReturn)).toBeUndefined()
  expect(press("no list|", onReturn)).toBeUndefined()
})

test("Tab moves the points that are selected in, and back out", () => {
  const back = (text: string, from: number, to: number) => onTab(text, from, to, true)
  const further = (text: string, from: number, to: number) => onTab(text, from, to, false)
  expect(press("- a\n- b|", further)).toBe("- a\n  - b|")
  expect(press("- |a\n\n- b\n|- c", further)).toBe("  - |a\n\n  - b\n|- c")
  expect(press("  - |a\n - b|", back)).toBe("- |a\n- b|")
  expect(press(" |- a", back)).toBe("|- a")
  expect(press("- a|", back)).toBeUndefined()
  expect(press("some| text", further)).toBe("some  | text")
})
