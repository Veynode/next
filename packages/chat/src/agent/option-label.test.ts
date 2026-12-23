import { expect, test } from "bun:test"

import { labelOf } from "./option-label"

/* The sentences are those of the adapters of Claude Code and Codex. */

test("a command that the card shows is not said again", () => {
  expect(labelOf("Yes, and don't ask again for git status commands", "git status")).toBe(
    "Always allow commands like this",
  )
  const long = "bun test | sort -u | head -n 40"
  expect(labelOf(`Yes, and don't ask again for commands that start with \`${long}\``, long)).toBe(
    "Always allow commands like this",
  )
})

test("any other scope stays", () => {
  expect(labelOf("Yes, and don't ask again for git commands", "git status")).toBe("Always allow git commands")
  expect(labelOf("Yes, and don't ask again for commands that start with `git`", "git status")).toBe(
    "Always allow commands that start with `git`",
  )
  expect(labelOf("Yes, and don't ask again for this command in this session", "git status")).toBe(
    "Always allow this command in this session",
  )
  expect(labelOf("Yes, and don't ask again for bun.sh")).toBe("Always allow bun.sh")
})

test("words that are not known stay as they are", () => {
  for (const name of ["Yes", "Yes, and always allow access to src/ from this project", "Always allow", "No"])
    expect(labelOf(name, "git status")).toBe(name)
})
