import { expect, test } from "bun:test"

import { codeHighlighter } from "./highlight"

test("a block that is being written shows all of its text at once, coloured as far as it was", async () => {
  type Result = NonNullable<ReturnType<typeof codeHighlighter.highlight>>
  const themes = codeHighlighter.getThemes()
  const shown = (code: string, answer?: (result: Result) => void) =>
    codeHighlighter.highlight({ code, language: "json" as never, themes, isIncomplete: true }, answer)!.tokens
  const textOf = (lines: Result["tokens"]) =>
    lines.map((line) => line.map(({ content }) => content).join("")).join("\n")

  const start = '{\n  "a": 1'
  await new Promise<Result>((done) => expect(textOf(shown(start, done))).toBe(start))
  const more = `${start}23,\n  "b"\n`
  const lines = shown(more)
  expect(textOf(lines)).toBe(more)
  expect(lines[1]!.some(({ color }) => color)).toBe(true)
  expect(lines[2]!.some(({ color }) => color)).toBe(false)
  // The end of its fence came in two parts, and the first was taken for a line of it.
  await new Promise<Result>((done) => shown(`${start}\n\`\``, done))
  expect(shown(start)[1]!.every(({ content, color }) => color || !content.trim())).toBe(true)
  // Another block begins plain.
  expect(shown("[1")).toEqual([[{ content: "[1" }]] as never)
})
