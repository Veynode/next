import { expect, test } from "bun:test"
import type { SessionConfigOption } from "@veynode/protocol"

import { withChosen } from "./use-configure"

test("what was chosen last shows, unless the agent does not have it", () => {
  const model = (currentValue: string): SessionConfigOption => ({
    ...{ id: "model", name: "Model", type: "select", currentValue },
    options: [
      { value: "a", name: "A" },
      { value: "b", name: "B" },
    ],
  })
  const fast = { id: "fast", name: "Fast", type: "boolean", currentValue: false } as const
  const config = [model("a"), fast]
  const choose = (configId: string, value: string | boolean) => ({ configId, value })
  expect(withChosen(config, [choose("model", "b"), choose("fast", true)])).toEqual([
    model("b"),
    { ...fast, currentValue: true },
  ])
  expect(withChosen(config, [choose("model", "b"), choose("model", "a")])).toEqual(config)
  expect(withChosen(config, [choose("model", "c"), choose("effort", "high")])).toEqual(config)
})
