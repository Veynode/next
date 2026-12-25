import { expect, test } from "bun:test"

import { folded } from "@veynode/protocol/search"

import { placesIn } from "./marks"

const said = (text: string, ...words: string[]) => placesIn(text, words).map(([from, to]) => text.slice(from, to))

test("finds the words as they are written, whatever their capitals and accents", () => {
  expect(said("The Cache, a cafe\u0301 and the CAFÉ", "cache", "cafe")).toEqual(["Cache", "cafe\u0301", "CAFÉ"])
  expect(said("登录后再登录", "登录")).toEqual(["登录", "登录"])
  expect(said("İstanbul 👍 naïve", "istanbul", "naive")).toEqual(["İstanbul", "naïve"])
})

test("finds words whose letters go by those beside them, or are written in parts", () => {
  expect(said("Η ΟΔΟΣ μου, οδος", folded("ΟΔΟΣ"))).toEqual(["ΟΔΟΣ", "οδος"])
  for (const word of ["한글", "が", "각"]) {
    const text = `a ${word}. ${word.normalize("NFD")}!`
    expect(said(text, folded(word))).toEqual([word, word.normalize("NFD")])
  }
})

test("has one place where words lie over each other, and two where they only meet", () => {
  expect(said("searching", "arch", "search", "chi")).toEqual(["searchi"])
  expect(placesIn("foobar", ["bar", "foo"])).toEqual([
    [0, 3],
    [3, 6],
  ])
})
