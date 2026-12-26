import { expect, test } from "bun:test"

import { wayOf } from "./install"

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit"
const safari = `${MAC}/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15`
const chrome = `${MAC}/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36`
const pixel =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36"
const firefox = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:150.0) Gecko/20100101 Firefox/150.0"
const way = (userAgent: string, isHosted = true, maxTouchPoints = 0) => wayOf({ userAgent, maxTouchPoints }, isHosted)

test("each browser has its own way to install the page", () => {
  expect([way(safari), way(safari, true, 5), way(chrome), way(pixel), way(firefox)]).toEqual([
    "mac-safari",
    "ios",
    "desktop",
    "android",
    undefined,
  ])
})

test("where the app would not have the key of a computer's own page, it is not offered", () => {
  expect([way(safari, false), way(safari, false, 5), way(chrome, false)]).toEqual([undefined, undefined, "desktop"])
})
