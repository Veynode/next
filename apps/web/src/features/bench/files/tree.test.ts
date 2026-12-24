import { expect, test } from "bun:test"

import { folderIn, marksOf, rowsOf, seenFolders } from "./tree"

const listing = {
  version: "1",
  folders: [
    {
      path: "",
      entries: [{ name: "dist", folder: true, ignored: true }, { name: "src", folder: true }, { name: "a" }],
    },
    { path: "dist", entries: [{ name: "out.js" }] },
    { path: "src", entries: [] },
  ],
} as const
const drawn = (open: string[], settled = true) =>
  rowsOf(
    { ...listing, folders: listing.folders.map((one) => ({ ...one, entries: [...one.entries] })) },
    new Set(open),
    new Map(),
    settled,
  ).map(({ id, depth, ignored, note }) => `${"-".repeat(depth)}${note ?? id}${ignored ? " ignored" : ""}`)

test("an open folder is followed by what is in it, or by why there is nothing", () => {
  expect(drawn([])).toEqual(["dist ignored", "src", "a"])
  expect(drawn(["dist", "src"])).toEqual(["dist ignored", "-dist/out.js ignored", "src", "-Empty", "a"])
})

test("a folder that is not listed is still on its way, or cannot be opened", () => {
  const listed = { version: "1", folders: [{ path: "", entries: [{ name: "src", folder: true as const }] }] }
  expect(rowsOf(listed, new Set(["src"]), new Map(), false)).toHaveLength(1)
  expect(rowsOf(listed, new Set(["src"]), new Map(), true)[1]?.note).toBe("This folder cannot be opened")
})

test("only open folders that can be seen are asked for", () => {
  expect(seenFolders(new Set(["a/b", "a", "c/d", "e"]))).toEqual(["", "a", "a/b", "e"])
})

test("Git's marks are for the chat's folder, and reach the folders around a file", () => {
  const files = [
    { path: "web/src/a.ts", kind: "changed" },
    { path: "web/old/b.ts", kind: "deleted" },
    { path: "website/c.ts", kind: "new" },
  ] as const
  expect([...marksOf(files, "web/")]).toEqual([
    ["src/a.ts", "changed"],
    ["src", "inside"],
    ["old", "inside"],
  ])
  expect(marksOf(files, "").get("website/c.ts")).toBe("new")
})

test("a Git App that does not say where the folder is still has marks for one that is all of the repository", () => {
  expect(folderIn({ top: "/shop", folder: "web/" }, "/shop/web")).toBe("web/")
  expect(folderIn({ top: "/shop" }, "/shop")).toBe("")
  expect(folderIn({ top: "/shop" }, "/shop/web")).toBeUndefined()
})
