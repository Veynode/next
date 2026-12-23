import { expect, test } from "bun:test"
import type { Timeline } from "@veynode/chat/log"

import { lastAnswer } from "./last-answer"

type Item = Timeline["items"][number]
const item = (kind: "prompt" | "tool" | "text", text: string, parent?: string) => ({ kind, text, parent }) as Item
const timeline = (items: Item[], running = false) => ({ items, running }) as Timeline

test("the answer is what the agent said after the last thing it did", () => {
  const items = [
    item("prompt", "Why?"),
    item("text", "Let me look."),
    item("tool", "Read"),
    item("text", "Because of this.\n"),
    item("text", "To itself.", "a subagent"),
    item("text", "And that."),
  ]
  expect(lastAnswer(timeline(items))).toBe("Because of this.\n\nAnd that.")
  expect(lastAnswer(timeline(items, true))).toBeUndefined()
  expect(lastAnswer(timeline([...items, item("prompt", "And now?")]))).toBeUndefined()
})
