import { expect, test } from "bun:test"

import type { ChatMessage } from "../model"
import { askedIn, rowsOf } from "./rows"

const say = (from: "me" | "bot", more: object = {}) => ({ id: "", from, text: "words", ...more }) as ChatMessage
const read = (messages: ChatMessage[], how: object = {}) =>
  rowsOf(messages, { plain: false, apps: true, ...how }).map(({ above, joins }) => [above, joins])

test("bubbles of one speaker are a run, and meet where nothing is between them", () => {
  expect(read([say("me"), say("me"), say("me"), say("bot"), say("bot")])).toEqual([
    [0, "below"],
    [4, "above below"],
    [4, "above"],
    [12, "below"],
    [4, "above"],
  ])
  expect(read([say("bot", { work: {} }), say("bot")])).toEqual([
    [0, undefined],
    [4, "above"],
  ])
})

test("an App that is not drawn is not between two bubbles", () => {
  const talk = [say("bot", { app: "a" }), say("bot")]
  expect(read(talk)[0]).toEqual([0, undefined])
  expect(read(talk, { apps: false })[0]).toEqual([0, "below"])
})

test("a time, a thought or a card without words ends a run", () => {
  for (const more of [{ time: "12:00" }, { thought: {} }, { text: "", approval: {} }])
    expect(read([say("bot"), say("bot", more)])).toEqual([
      [0, undefined],
      [12, undefined],
    ])
})

test("without bubbles they are paragraphs", () => {
  expect(read([say("bot"), say("bot"), say("me"), say("me")], { plain: true })).toEqual([
    [0, undefined],
    [20, undefined],
    [12, "below"],
    [4, "above"],
  ])
})

test("what the Bot waits for is the last thing without an answer", () => {
  const ask = (question: string, answer?: boolean) => say("bot", { approval: { question, answer } })
  expect(askedIn([ask("a"), ask("b", false), say("me")])).toBe("a")
  expect(askedIn([ask("a", true), say("bot", { takeover: { task: "Sign in", state: "waiting" } })])).toBe("Sign in")
  expect(askedIn([ask("a", true), say("bot", { takeover: { task: "Sign in", state: "done" } })])).toBeUndefined()
})
