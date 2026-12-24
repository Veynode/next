import type { Command } from "@veynode/protocol"

const FIRST = /^\s*\/(\S+)\s*/

/** The command the words start with, if it is one. */
export function commandIn(text: string, commands: Command[]): string | undefined {
  const name = FIRST.exec(text)?.[1]
  return commands.some((command) => command.name === name) ? name : undefined
}

/**
 * What comes after `/clear`, or `/new` and `/reset` as Claude Code also calls it. Empty for the command alone, undefined
 * for any other words, and where the agent has a command of that name itself.
 */
export function askedAfresh(text: string, commands: Command[]): string | undefined {
  const [, name, words] = /^\s*\/(clear|new|reset)(?!\S)([\s\S]*)$/i.exec(text) ?? []
  return commands.some((command) => command.name === name?.toLowerCase()) ? undefined : words?.trim()
}

/** Puts a command before the words, in the place of another: agents know one only at the start. */
export function withCommand(text: string, name: string, commands: Command[]): string {
  const words = commandIn(text, commands) === undefined ? text.trimStart() : text.replace(FIRST, "")
  return `/${name} ${words}`
}
