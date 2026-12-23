import { expect, test } from "bun:test"

import { heightInTalk, MOST, TRIAL } from "./inline"

test("an App is as high as it says, up to a point, and one that fills its place or is far higher is not shown", () => {
  expect([198, 455.2, MOST, 600].map(heightInTalk)).toEqual([198, 456, MOST, MOST])
  expect([0, TRIAL, 859, 1985].map(heightInTalk)).toEqual([null, null, null, null])
})
