import type { AvailableCommand } from "@veynode/protocol"

/**
 * An agent has its skills among its commands. Claude Code and Codex mark them, each in its way, for whoever knows the
 * extension of ACP that the node asks for. The others do not say.
 */
export const skillsOf = (commands: AvailableCommand[]): AvailableCommand[] =>
  commands.filter(({ _meta }) => {
    const { air } = (_meta?.jetbrains ?? {}) as { air?: { kind?: unknown; skillPath?: unknown } }
    return air?.kind === "skill" || air?.skillPath !== undefined
  })

const FIRST = /^\s*\/(\S+)\s*/

/** The command the words start with, if it is one. */
export function commandIn(text: string, commands: AvailableCommand[]): string | undefined {
  const name = FIRST.exec(text)?.[1]
  return commands.some((command) => command.name === name) ? name : undefined
}

/** Puts a command before the words, in the place of another: agents know one only at the start. */
export function withCommand(text: string, name: string, commands: AvailableCommand[]): string {
  const words = commandIn(text, commands) === undefined ? text.trimStart() : text.replace(FIRST, "")
  return `/${name} ${words}`
}
