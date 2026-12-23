import { expect, test } from "bun:test"
import { createMemoryHistory } from "@tanstack/react-router"
import { createNavigator, defineRoutes, type RouteConfig, routerHistory } from "@veynode/navigation"

import { isBench, isSession, sessionPages, sessionPagesIn } from "./navigation"

function setup(url: string) {
  const history = createMemoryHistory({ initialEntries: [url] })
  const table = defineRoutes({ list: { path: "/a" }, item: { path: "/a/:id" }, info: { path: "/a/:id/info" } })
  return { history, navigator: createNavigator(table, { history: routerHistory(history) }) }
}

test("the stack and the router see the same page", () => {
  const { history, navigator } = setup("/a")
  navigator.to("item", { id: "1" }, { search: { q: "x" } })
  expect(history.location.href).toBe("/a/1?q=x")
  expect(navigator.getState().index).toBe(1)
  history.push("/a/1/info")
  expect(navigator.getState().stack.map((e) => e.path)).toEqual(["/a", "/a/1", "/a/1/info"])
  expect(navigator.getState().index).toBe(2)
})

test("up goes back to the parent when it is the page before, and replaces a deep link", () => {
  const { history, navigator } = setup("/a")
  navigator.to("item", { id: "1" })
  navigator.up()
  expect(history.location.pathname).toBe("/a")
  expect(history.canGoBack()).toBe(false)

  const deep = setup("/a/1/info")
  deep.navigator.up()
  expect(deep.history.location.pathname).toBe("/a/1")
  expect(deep.history.length).toBe(1)
})

test("a redirect by the router keeps the place in the history", () => {
  const { history, navigator } = setup("/a")
  history.replace("/a/1")
  expect(navigator.getState().url).toBe("/a/1")
  expect(navigator.getState().canGoBack).toBe(false)
  navigator.to("info", { id: "1" })
  history.replace("/a/2")
  expect(navigator.getState().index).toBe(1)
})

test("a session goes back to the page it was opened from, and so does its bench", () => {
  const names = ["/", "/overview", ...Object.values(sessionPages).flatMap((pages) => Object.values(pages))]
  const pages = Object.fromEntries(
    names.map((name): [string, RouteConfig] => [name, { path: name.replaceAll("$", ":") }]),
  )
  for (const [from, under] of [
    ["/", sessionPages.list],
    ["/overview", sessionPages.overview],
  ] as const) {
    const history = createMemoryHistory({ initialEntries: [from] })
    const navigator = createNavigator(defineRoutes(pages), { history: routerHistory(history) })
    navigator.to(under.session, { sessionId: "1" })
    navigator.to(sessionPagesIn(navigator.getState().stack).bench, { sessionId: "1" })
    const { stack } = navigator.getState()
    expect(stack.filter(isSession).length).toBe(1)
    expect(stack.filter(isBench).length).toBe(1)
    navigator.up()
    expect(navigator.getState().stack.at(-1)?.name).toBe(under.session)
    navigator.up()
    expect(navigator.getState().url).toBe(from)
    expect(history.canGoBack()).toBe(false)
  }
})
