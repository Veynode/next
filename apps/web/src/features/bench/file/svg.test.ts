import type { FileContent } from "@veynode/protocol"
import { expect, test } from "bun:test"

import { asRead, asText } from "./svg"

const picture = (bytes: Uint8Array, mimeType = "image/svg+xml"): FileContent => ({
  kind: "picture",
  version: "1",
  mimeType,
  data: bytes.toBase64(),
  edit: true,
})

test("an SVG is read as its text, and is the same picture again once that is saved", () => {
  const text = "<svg><title>é 图</title></svg>\n"
  const read = asText(picture(new TextEncoder().encode(text)))
  expect(read).toMatchObject({ kind: "text", version: "1", text, edit: true })
  if (read.kind !== "text") throw new Error("It is no text")
  expect(asRead("a.SVG", read)).toEqual(picture(new TextEncoder().encode(text)))
  expect(asRead("a.md", read)).toBe(read)
})

test("what would not come back as it was stays a picture", () => {
  const latin = picture(new Uint8Array([0x3c, 0xe9, 0x3e]))
  expect(asText(latin)).toBe(latin)
  const png = picture(new Uint8Array([1, 2]), "image/png")
  expect(asText(png)).toBe(png)
})
