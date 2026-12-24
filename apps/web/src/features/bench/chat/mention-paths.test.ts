import { expect, test } from "bun:test"

import { withFolders } from "./mention-paths"

test("the topmost folders with the words come before the files", () => {
  const files = ["src/composer/Composer.tsx", "src/composer/parts/a.ts", "docs/composer.md"]
  expect(withFolders(files, "Compo")).toEqual(["src/composer/", ...files])
  expect(withFolders(files, "src/")).toEqual(["src/", ...files])
  expect(withFolders(files, "a.ts")).toEqual(files)
})
