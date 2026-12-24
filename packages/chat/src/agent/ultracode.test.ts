import type { SessionConfigOption } from "@veynode/protocol"
import { expect, test } from "bun:test"

import { wordsThatShine } from "./ultracode"

test("the word counts where it is one, and only if the agent knows it", () => {
  const config: SessionConfigOption[] = [{ id: "ultracode", name: "Ultracode", type: "boolean", currentValue: false }]
  const words = wordsThatShine(config)!
  const found = (text: string) => [...text.matchAll(words)].map(({ index }) => index)
  expect(found("ultracode review, then Ultracode.")).toEqual([0, 23])
  expect(found("用ultracode看看")).toEqual([1])
  expect(found("src/ultracode ultracode.tsx ultracode/a my-ultracode ultracoded /ultracode")).toEqual([])
  expect(wordsThatShine([])).toBeUndefined()
})
