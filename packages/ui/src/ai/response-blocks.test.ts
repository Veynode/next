import { expect, test } from "bun:test"

import { responseBlocks } from "./response-blocks"

const kinds = (markdown: string) => responseBlocks(markdown).map(({ type }) => type)

test("the blocks of an answer", () => {
  expect(kinds("# a\n\nb\n\n- c\n\n```\nd\n```\n\n| e |\n| --- |\n| f |")).toEqual([
    "heading",
    "paragraph",
    "list",
    "code",
    "table",
  ])
})

test("bold next to Chinese punctuation is bold", () => {
  expect(JSON.stringify(responseBlocks("**消息。**列表"))).toContain('"strong"')
})

test("a picture is its description", () => {
  expect(JSON.stringify(responseBlocks("![a cat](https://a.b/c.png) ![](https://a.b/d.png)"))).toMatch(
    /"value":"a cat".*"value":"Picture"/,
  )
})

test("code without the empty lines that are not drawn", () => {
  const [code] = responseBlocks("```\n\n\na\n\nb\n\n\n```")
  expect(code).toMatchObject({ type: "code", value: "\na\n\nb" })
})

test("formulas have to be drawn to know how high they are", () => {
  expect(kinds("a\n\n$x$")).toEqual(["math"])
  expect(kinds("from $5 to $10")).toEqual(["paragraph"])
})
