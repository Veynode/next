import { expect, test } from "bun:test"
import { runInNewContext } from "node:vm"

import { MOST_STORED } from "./bridge"
import { withStorage } from "./storage"

/** Runs what is put into the page, as a page without an origin would. */
function run(stored: Record<string, string>) {
  const code = /<script>([\s\S]*)<\/script>/.exec(withStorage("", stored))![1]!
  const window = {} as { localStorage: Storage; sessionStorage: Storage }
  const told: unknown[] = []
  const parent = { postMessage: ({ params }: { params: unknown }) => told.push(params) }
  runInNewContext(code, { window, parent, DOMException })
  return { localStorage: window.localStorage, sessionStorage: window.sessionStorage, told }
}

test("an App without an origin has what it kept, and each change is told", () => {
  const { localStorage, sessionStorage, told } = run({ page: "3", "</script>": "<b>", __proto__x: "1" })
  expect(localStorage.getItem("page")).toBe("3")
  expect(localStorage.getItem("</script>")).toBe("<b>")
  expect(localStorage.getItem("none")).toBeNull()
  expect(Object.keys(localStorage)).toEqual(["page", "</script>", "__proto__x"])
  localStorage.setItem("page", 4 as never)
  localStorage["zoom"] = "2"
  expect([localStorage["page"], localStorage.length, "zoom" in localStorage]).toEqual(["4", 4, true])
  delete localStorage["zoom"]
  localStorage.removeItem("none")
  localStorage.clear()
  expect(localStorage.length).toBe(0)
  expect(told).toEqual([
    { key: "page", value: "4" },
    { key: "zoom", value: "2" },
    { key: "zoom", value: null },
    { key: null, value: null },
  ])
  // This one goes with the App.
  sessionStorage.setItem("a", "b")
  expect([sessionStorage.getItem("a"), told.length]).toEqual(["b", 4])
})

test("an App that wants to keep too much hears it as from a browser, and keeps what it had", () => {
  const { localStorage, told } = run({ a: "1" })
  expect(() => localStorage.setItem("a", "x".repeat(MOST_STORED))).toThrow("no more room")
  expect([localStorage.getItem("a"), told]).toEqual(["1", []])
})

test("the storage comes after the doctype, and before all of the App's own", () => {
  const html = "<!-- made by hand -->\n<!DOCTYPE html><html><script>1</script></html>"
  expect(withStorage(html, {})).toMatch(/^<!-- made by hand -->\n<!DOCTYPE html><script>[^]*<html><script>1/)
  expect(withStorage("<p>1</p>", {})).toStartWith("<script>")
})
