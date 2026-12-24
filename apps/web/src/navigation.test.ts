import { expect, test } from "bun:test"
import { type AnyRouter, createMemoryHistory } from "@tanstack/react-router"
import { createNavigator, defineRoutes, routerHistory } from "@veynode/navigation"

import { createAppNavigator } from "./navigation"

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

test("what was open under Overview is found at its address of now", () => {
  const paths = ["/", "/overview", "/tabs", "/s/$sessionId", "/s/$sessionId/bench"]
  const routes = paths.map((fullPath) => [fullPath, { fullPath, options: { staticData: { page: {} } } }])
  const router = { routesById: Object.fromEntries(routes) } as AnyRouter
  const at = (url: string) =>
    createAppNavigator(router, { history: createMemoryHistory({ initialEntries: [url] }) }).getState().url
  expect(at("/overview/s/1/bench?sheet=a")).toBe("/s/1/bench?sheet=a")
  expect(at("/overview/computers/2")).toBe("/tabs")
  expect(at("/settings/computers/2")).toBe("/tabs")
})
