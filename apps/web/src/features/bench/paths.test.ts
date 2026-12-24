import { expect, test } from "bun:test"

import { homely, pathFrom, withName } from "./paths"

test("a path leads on from its folder, from the home folder, or from the root", () => {
  const paths = {
    "src/a.ts": "/u/me/w/src/a.ts",
    "./a.ts": "/u/me/w/a.ts",
    "../../b/./c.ts": "/u/b/c.ts",
    "../../../../a.ts": "/a.ts",
    "~/a.ts": "/u/me/a.ts",
    "~a/b.ts": "/u/me/w/~a/b.ts",
    "/etc//x/": "/etc/x",
  }
  expect(Object.keys(paths).map((path) => pathFrom("/u/me/w", path, "/u/me"))).toEqual(Object.values(paths))
})

test("on Windows a path starts at a disk, whichever way it is written", () => {
  const from = (path: string) => pathFrom("C:/Users/me/w", path, "C:/Users/me")
  expect(from("src\\a.ts")).toBe("C:/Users/me/w/src/a.ts")
  expect(from("D:\\b\\..\\c.ts")).toBe("D:/c.ts")
  expect(from("/C:/b/c.ts")).toBe("C:/b/c.ts")
  expect(from("~\\a.ts")).toBe("C:/Users/me/a.ts")
  expect(homely("C:/Users/me/a.ts")).toBe("~/a.ts")
})

test("a name alone is found by all of it, and the first one counts", () => {
  expect(withName("rows.ts", ["src/grows.ts", "src/rows.tsx", "src/chat/rows.ts", "rows.ts"])).toBe("src/chat/rows.ts")
  expect(withName("rows.ts", ["rows.ts/a.md"])).toBeUndefined()
})
