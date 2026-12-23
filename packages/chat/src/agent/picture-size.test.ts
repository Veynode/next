import { expect, test } from "bun:test"

import { drawnSize } from "./picture-size"

const picture = (width: number, height: number) => ({
  data: "",
  mimeType: "image/png",
  named: { name: "a", width, height },
})

test("a picture is drawn whole and never larger than it is", () => {
  expect(drawnSize(picture(40, 30))).toEqual({ width: 40, height: 30 })
  expect(drawnSize(picture(800, 300))).toEqual({ width: 320, height: 120 })
  expect(drawnSize(picture(300, 900))).toEqual({ width: 85, height: 256 })
  // A strip is wider, so that it can be read.
  expect(drawnSize(picture(1700, 100))).toEqual({ width: 640, height: 38 })
  expect(drawnSize({ data: "AAAA", mimeType: "image/png" })).toEqual({ width: 320, height: 256 })
})
