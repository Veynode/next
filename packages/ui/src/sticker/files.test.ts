import { expect, test } from "bun:test"

import type { StickerKind } from "./art"
import { fileSticker } from "./files"

test("a file's sticker goes by what is after the last dot, or by a name that has none", () => {
  const kinds: Record<string, StickerKind> = {
    "src/page.test.ts": "ts",
    "src.rs/main.C": "c",
    "photo.PNG": "picture",
    Dockerfile: "config",
    "app/.env.local": "config",
    ".gitignore": "git",
    "package.json": "json",
    "web/package-lock.json": "lock",
    LICENSE: "doc",
    "notes.unknown": "doc",
    // Not what every object has of itself.
    "x.constructor": "doc",
  }
  expect(Object.fromEntries(Object.keys(kinds).map((path) => [path, fileSticker(path)]))).toEqual(kinds)
})
