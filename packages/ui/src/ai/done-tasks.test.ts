import { expect, test } from "bun:test"

import { responseBlocks } from "./response-blocks"

test("the words of a task that is done are struck, and not what is under it", () => {
  const [list] = responseBlocks("- [x] a **b**\n  - [ ] c\n- [ ] d")
  const struck = JSON.stringify(list).split('"delete"')
  expect(struck).toHaveLength(2)
  expect(list).toMatchObject({
    children: [
      {
        children: [
          { children: [{ type: "delete", children: [{ value: "a " }, { type: "strong" }] }] },
          { type: "list" },
        ],
      },
      { children: [{ children: [{ type: "text", value: "d" }] }] },
    ],
  })
})
