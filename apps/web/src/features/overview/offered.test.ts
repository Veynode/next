import { expect, test } from "bun:test"
import type { McpServerInfo } from "@veynode/protocol"

import type { Place } from "../../data/nodes"
import { offeredBy } from "./offered"

const server = (name: string, title: string, more: Partial<McpServerInfo> = {}): McpServerInfo => ({
  name,
  target: "",
  status: "off",
  entries: [{ tool: "open", title, alone: true }],
  ...more,
})
const place = (name: string, servers: McpServerInfo[], status = "online") =>
  ({ name, view: { status, servers } }) as Place

const shown = (places: Place[]) => offeredBy(places).map(({ title, detail }) => [title, detail].join("/"))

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
