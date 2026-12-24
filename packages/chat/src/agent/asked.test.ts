import { expect, test } from "bun:test"

import { askedAt, pathMention, shellIn } from "./asked"
import { recalled } from "./recalled"

/** The caret is where the | is. */
const asked = (all: string) => {
  const caret = all.indexOf("|")
  const text = all.replace("|", "")
  const found = askedAt(text, caret)
  return found && [found.sign, found.words, found.first, text.slice(found.from, found.to)]
}

test("a name is asked for where the caret is", () => {
  expect(asked("/re|")).toEqual(["/", "re", true, "/re"])
  expect(asked("/re|view a.ts")).toEqual(["/", "review", true, "/review"])
  expect(asked("then /PD|")).toEqual(["/", "pd", false, "/PD"])
  expect(asked("@|")).toEqual(["@", "", false, "@"])
  expect(asked("compare @src/a.|ts with")).toEqual(["@", "src/a.ts", false, "@src/a.ts"])
  expect(asked("看@Gi|帮我")).toEqual(["@", "gi", false, "@Gi"])
})

test("an address, a path and a name that is over ask for nothing", () => {
  for (const text of ["a@b|", "node_modules/@types|", "see /etc/ho|", "a / |", "/pdf |", "@Git |", '@"a b"|'])
    expect(asked(text)).toBeUndefined()
})

test("a path with a space is in quotes", () => {
  expect(pathMention("src/a.ts")).toBe("@src/a.ts")
  expect(pathMention("my notes/a.md")).toBe('@"my notes/a.md"')
})

test("a command of the person's is after the first sign", () => {
  expect(shellIn("! ls -a\npwd")).toBe("ls -a\npwd")
  expect(shellIn("!")).toBe("")
  expect(shellIn("wow!")).toBeUndefined()
})

test("what was asked comes back as it was typed", () => {
  const ran = "<bash-input>ls a&b</bash-input><bash-stdout>a</bash-stdout><bash-stderr></bash-stderr>"
  const pasted = "Why?\n\n<pasted_content>\nlong\n</pasted_content>"
  expect(recalled(["Hi\r\nyou", "Hi\nyou", ran, pasted, "<system-reminder>\na\n</system-reminder>"])).toEqual([
    "Hi\nyou",
    "!ls a&b",
    "Why?",
  ])
})
