import { expect, test } from "bun:test"
import type { McpServerInfo } from "@veynode/protocol"

import type { Place } from "../../data/nodes"
import { type Offered, offeredBy, rowOf } from "./offered"

const server = (name: string, title: string, more: Partial<McpServerInfo> = {}): McpServerInfo => ({
  name,
  target: "",
  pairs: [],
  status: "off",
  entries: [{ tool: "open", title, alone: true }],
  ...more,
})
const place = (name: string, servers: McpServerInfo[], status = "online") =>
  ({ name, view: { status, servers } }) as Place

const words = (apps: Offered[]) => apps.map(({ title, detail }) => [title, detail].join("/"))
const shown = (places: Place[]) => words(offeredBy(places))

test("only what can be opened now and without a chat is offered", () => {
  const servers = [
    server("a", "A"),
    server("b", "B", { switchedOff: true }),
    server("c", "C", { status: "sign_in" }),
    server("d", "D", { entries: [{ tool: "open", title: "D" }] }),
  ]
  expect(shown([place("Mac", servers), place("Away", [server("e", "E")], "offline")])).toEqual(["A/"])
})

test("two of the same title say which computer they are on, or which server they are of", () => {
  const notes = server("notes", "Notes")
  expect(shown([place("Mac", [notes, server("a", "A")]), place("Mini", [notes])])).toEqual([
    "Notes/Mac",
    "A/",
    "Notes/Mini",
  ])
  expect(shown([place("Mac", [notes, server("more", "Notes")])])).toEqual(["Notes/notes", "Notes/more"])
})

test("in the row that is there each App keeps its place, and those of a computer that answers late come after them", () => {
  const [mac, mini] = [place("Mac", [server("a", "A")]), place("Mini", [server("b", "B")])]
  const before = offeredBy([mac])
  expect(rowOf(offeredBy([mac]), before)).toBe(before)
  expect(words(rowOf(offeredBy([mini, mac]), before))).toEqual(["A/", "B/"])
  expect(words(rowOf(offeredBy([mini]), before))).toEqual(["A/", "B/"])
  expect(rowOf(before, [])).toEqual([])
})
