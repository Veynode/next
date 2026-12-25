import { expect, test } from "bun:test"

import { folderIn, picturesBeside } from "./beside"

test("the pictures of a folder are those to turn to", () => {
  expect(folderIn("/a", "/a/shots/2.png")).toBe("shots")
  expect(folderIn("/a", "/a/2.png")).toBe("")
  expect(folderIn("/a", "./shots/2.png")).toBe("shots")
  expect(folderIn("C:\\a", "C:\\a\\shots\\2.png")).toBe("shots")
  expect(folderIn("/a", "/ab/2.png")).toBeUndefined()
  const entries = [{ name: "old.png", folder: true as const }, { name: "1.PNG" }, { name: "2.png" }, { name: "x.ts" }]
  const listing = { version: "", folders: [{ path: "shots", entries }] }
  expect(picturesBeside(listing, "/a/shots/2.png")).toEqual(["/a/shots/1.PNG", "/a/shots/2.png"])
  expect(picturesBeside(listing, "shots/2.png")).toEqual(["shots/1.PNG", "shots/2.png"])
  expect(picturesBeside(listing, "/a/shots/gone.png")).toEqual(["/a/shots/gone.png"])
  expect(picturesBeside(undefined, "/a/2.png")).toEqual(["/a/2.png"])
})
