import { expect, test } from "bun:test"

import { wordAt } from "./held-text"

const word = (text: string, at: number) => {
  const found = wordAt(text, at)
  return found && text.slice(found.start, found.end)
}

test("a path, an address and an option are words of their own", () => {
  const line = "open ~/a-b/c.ts:12 --at=https://x.dev/?q=1 (done)"
  expect(word(line, 9)).toBe("~/a-b/c.ts:12")
  expect(word(line, 30)).toBe("--at=https://x.dev/?q=1")
  expect(word(line, 45)).toBe("done")
})

test("a finger on either edge of a word is on it, one on blanks is on none", () => {
  expect(word("  one  two", 2)).toBe("one")
  expect(word("  one  two", 5)).toBe("one")
  expect(word("  one   two", 6)).toBeUndefined()
  expect(word("", 0)).toBeUndefined()
})
