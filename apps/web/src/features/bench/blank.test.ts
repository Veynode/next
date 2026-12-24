import { expect, test } from "bun:test"
import type { TimelineItem } from "@veynode/chat/log"

import { localPages, writtenAs } from "./blank"

test("words are an address, what may also be a file, or something to look for", () => {
  expect(writtenAs(" 3000 ")).toEqual({ url: "http://localhost:3000/", is: "sure" })
  expect(writtenAs("localhost:5173/a")).toEqual({ url: "http://localhost:5173/a", is: "sure" })
  expect(writtenAs("https://example.com")).toEqual({ url: "https://example.com/", is: "sure" })
  expect(writtenAs("example.com")).toEqual({ url: "https://example.com/", is: "maybe" })
  expect(writtenAs("checkout.tsx")?.is).toBe("maybe")
  expect(writtenAs("google.com")?.is).toBe("maybe")
  expect(writtenAs("check out")?.is).toBe("search")
  expect(writtenAs("about:blank")).toBeUndefined()
  expect(writtenAs("  ")).toBeUndefined()
})

test("the pages an agent spoke of are each there once, the last one first, without the signs around them", () => {
  const say = (text: string) => ({ kind: "text", text }) as TimelineItem
  const items = [
    say("It runs at http://localhost:3000. See **http://localhost:3000/a?b=1**, or [this](http://127.0.0.1:8080/)."),
    { kind: "prompt", text: "http://localhost:1" } as TimelineItem,
    say("Again at `http://localhost:3000`，and https://example.com is not here."),
  ]
  expect(localPages(items)).toEqual(["http://localhost:3000/", "http://127.0.0.1:8080/", "http://localhost:3000/a?b=1"])
})
