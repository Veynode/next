import { expect, test } from "bun:test"

import { type Attachment, attachPath } from "./attachments"
import { drawnOver, unsentId, unsentPicturesOf } from "./pictures"

const picture = (name: string): Attachment => ({
  ...{ name, size: 3 },
  content: { type: "image", mimeType: "image/png", data: "AAAA" },
})
const svg: Attachment = {
  ...{ name: "logo.svg", size: 3 },
  content: { type: "file", name: "logo.svg", mimeType: "image/svg+xml", data: "AAAA" },
}

test("every picture in the composer can be drawn on, also one that goes as a file or is only named", () => {
  const named = attachPath("/x/shot.png")
  const attached = [picture("a.png"), attachPath("/x/notes.md"), svg, named]
  expect(unsentPicturesOf(attached).map(({ id, path }) => [id, path])).toEqual([
    [unsentId(0), undefined],
    [unsentId(2), undefined],
    [unsentId(3), "/x/shot.png"],
  ])
  const made = [picture("marked.png")]
  expect(drawnOver(attached, unsentId(0), made)).toEqual([attached[0]!, made])
  expect(drawnOver(attached, unsentId(2), made)).toEqual([svg, made])
  // The agent still has to know which file it is.
  expect(drawnOver(attached, unsentId(3), made)).toEqual([named, [named, ...made]])
})
