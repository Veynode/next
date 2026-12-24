import { expect, test } from "bun:test"

import { keepSight, sightOf } from "./sights"

const sight = (picture: string) => ({ picture, isDark: false, at: 0 })

test("only the pictures of the tabs that were left last are kept", () => {
  for (let i = 0; i < 24; i++) keepSight(`tab-${i}`, sight(`${i}`))
  keepSight("tab-0", sight("again"))
  keepSight("tab-24", sight("24"))
  expect(sightOf("tab-1")).toBeUndefined()
  expect(sightOf("tab-0")?.picture).toBe("again")
  expect(sightOf("tab-24")).toBeDefined()
})
