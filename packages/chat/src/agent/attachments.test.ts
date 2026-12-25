import { expect, test } from "bun:test"

import { type Attachment, attachPath, attachPictured, attachSelection, putBack, sizeOf } from "./attachments"
import { promptOf } from "./unsent"

test("prompts that are taken back come before what was being written, in their order", () => {
  const file = { type: "file" as const, name: "prices.xlsx", data: "AAAA" }
  const picture = { type: "image" as const, mimeType: "image/png", data: "AAAAAAAA" }
  const now = { text: "third", attached: [{ name: "b.png", size: 6, content: picture }] as Attachment[] }
  expect(
    putBack(now, [[{ type: "text", text: "first" }, file], [{ type: "text", text: "second" }], [picture]]),
  ).toEqual({
    text: "first\nsecond\nthird",
    attached: [
      { name: "prices.xlsx", size: 3, content: file },
      { name: "Picture", size: 6, content: picture },
      { name: "b.png", size: 6, content: picture },
    ],
  })
})

test("what was selected in a terminal comes back as that, and not as words", () => {
  const selected = attachSelection({ title: "Terminal", text: "a\nb" })
  expect(selected).toMatchObject({ name: "Terminal", detail: "2 lines" })
  const back = putBack({ text: "", attached: [] as Attachment[] }, [[{ type: "text", text: "Why?" }, selected.content]])
  expect(back).toEqual({ text: "Why?", attached: [selected] })
})

test("a window and its picture stay one, beside another picture", () => {
  const image = (data: string) => ({ type: "image" as const, mimeType: "image/png", data })
  const other: Attachment = { name: "Picture", size: 3, content: image("BBBB") }
  const attached = [
    ...attachPictured({ app: "Notes", text: "Milk" }, [{ name: "Notes.png", size: 3, content: image("AAAA") }]),
    other,
  ]
  expect(attached).toHaveLength(2)
  const prompt = promptOf({ text: "Why?", attached })
  expect(prompt.map(({ type }) => type)).toEqual(["text", "text", "image", "image"])
  expect(putBack({ text: "", attached: [] as Attachment[] }, [prompt])).toEqual({ text: "Why?", attached })
})

test("a file that was sent by its path comes back as that", () => {
  const path = "/work/src/a.ts"
  const back = putBack({ text: "", attached: [] as Attachment[] }, [[{ type: "path", path }]])
  expect(back).toEqual({ text: "", attached: [{ name: "a.ts", size: 0, content: { type: "path", path } }] })
  expect(back.attached).toEqual([attachPath(path)])
})

test("sizes", () => {
  expect([0, 999, 48_200, 999_900, 1_240_000].map(sizeOf)).toEqual(["0 B", "999 B", "48 KB", "1.0 MB", "1.2 MB"])
})
