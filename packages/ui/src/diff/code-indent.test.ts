import { expect, test } from "bun:test"

import { onReturnInCode, stepOf } from "./code-indent"

/** `|` is the caret. */
function enter(written: string, path = "a.ts", step = "  ") {
  const from = written.indexOf("|")
  const text = written.replace("|", "")
  const change = onReturnInCode(text, from, from, path, step)
  if (!change) return undefined
  const now = text.slice(0, change.from) + change.insert + text.slice(change.to)
  return `${now.slice(0, change.caret[0])}|${now.slice(change.caret[0])}`
}

test("Return stays as far in as the line, and goes further into a block", () => {
  expect(enter("a|")).toBeUndefined()
  expect(enter("  a|b")).toBe("  a\n  |b")
  expect(enter(" |   a")).toBe(" \n |   a")
  expect(enter("if (a) { |")).toBe("if (a) { \n  |")
  expect(enter("  f({|})")).toBe("  f({\n    |\n  })")
  expect(enter("f(|]")).toBe("f(\n  |]")
  expect(enter("def f():|", "a.py", "    ")).toBe("def f():\n    |")
  expect(enter("a:|", "a.ts")).toBeUndefined()
})

test("a step is what the file has", () => {
  expect(stepOf("a\n\tb", "a.go")).toBe("\t")
  expect(stepOf("/**\n * a\n */\na {\n    b\n        c", "a.ts")).toBe("    ")
  expect(stepOf("a", "a.ts")).toBe("  ")
  expect(stepOf("", "a.py")).toBe("    ")
})
