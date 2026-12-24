import { expect, test } from "bun:test"

import { askedAfresh, commandIn, skillsOf, withCommand } from "./commands"

const command = (name: string, air?: object) => ({
  name,
  description: "",
  ...(air && { _meta: { jetbrains: { air } } }),
})
const commands = [
  command("compact"),
  command("pdf", { version: 1, kind: "skill" }),
  command("plan", { version: 1, commandAction: "plan" }),
  command("$deploy", { version: 1, skillPath: "/skills/deploy/SKILL.md" }),
]

test("the skills are those that Claude Code or Codex mark", () => {
  expect(skillsOf(commands).map(({ name }) => name)).toEqual(["pdf", "$deploy"])
  expect(skillsOf([command("compact")])).toEqual([])
})

test("a command comes before the words, in the place of the one that is there", () => {
  expect(withCommand("", "pdf", commands)).toBe("/pdf ")
  expect(withCommand("Sum up\nthis", "pdf", commands)).toBe("/pdf Sum up\nthis")
  expect(withCommand("/pdf Sum up", "$deploy", commands)).toBe("/$deploy Sum up")
  // A path is no command.
  expect(withCommand("/etc/hosts is wrong", "pdf", commands)).toBe("/pdf /etc/hosts is wrong")
  expect(commandIn("/pdf", commands)).toBe("pdf")
  expect(commandIn("/etc/hosts", commands)).toBeUndefined()
})

test("a new chat begins with what comes after the command, unless the agent has one of that name", () => {
  expect(askedAfresh("/clear", commands)).toBe("")
  expect(askedAfresh("/NEW fix it\nnow", commands)).toBe("fix it\nnow")
  for (const text of ["/clearly", "/new/file", "see /clear", "clear"])
    expect(askedAfresh(text, commands)).toBeUndefined()
  expect(askedAfresh("/new", [command("new")])).toBeUndefined()
  expect(askedAfresh("/clear", [command("new")])).toBe("")
})
