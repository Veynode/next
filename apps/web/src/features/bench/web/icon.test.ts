import { expect, test } from "bun:test"

import { candidates } from "./icon"

const named = (href: string, more: Partial<{ type: string; sizes: string; media: string }> = {}) => ({
  ...{ href, type: "", sizes: "", media: "" },
  ...more,
})

test("a drawing comes first, then the smallest that is large enough, and the usual address last", () => {
  const icons = [
    named("https://cdn.test/16.png", { sizes: "16x16" }),
    named("https://cdn.test/192.png", { sizes: "192x192" }),
    named("https://cdn.test/96.png", { sizes: "96x96" }),
    named("https://cdn.test/dark.svg", { media: "(prefers-color-scheme: dark)" }),
    named("https://cdn.test/icon.svg?v=2"),
  ]
  expect(candidates("https://a.test/page", icons)).toEqual([
    "https://cdn.test/icon.svg?v=2",
    "https://cdn.test/96.png",
    "https://cdn.test/192.png",
    "https://a.test/favicon.ico",
  ])
  expect(candidates("https://a.test/", [])).toEqual(["https://a.test/favicon.ico"])
  // How a page says that it wants none.
  expect(candidates("https://a.test/", [named("data:,")])).toEqual([])
})

test("a page from the web has nothing fetched from the computer it is shown on, and a local one may", () => {
  const near = [
    named("http://127.0.0.1:3000/x.png"),
    named("https://localhost/x.png"),
    named("http://192.168.0.1/x.png"),
  ]
  expect(candidates("https://a.test/", near)).toEqual(["https://a.test/favicon.ico"])
  expect(candidates("http://localhost:5173/", [named("http://localhost:3000/x.png"), named("file:///x.png")])).toEqual([
    "http://localhost:3000/x.png",
    "http://localhost:5173/favicon.ico",
  ])
})
