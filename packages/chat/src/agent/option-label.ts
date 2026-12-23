const AGAIN = "Yes, and don't ask again for "

/**
 * An answer's words, shorter where the card says the rest. Claude Code and Codex repeat the command, which
 * is shown right above. What is allowed from then on is never left out: a scope that is not that command
 * stays, and so does every sentence that is not known here.
 */
export function labelOf(name: string, command?: string): string {
  if (!name.startsWith(AGAIN)) return name
  const scope = name.slice(AGAIN.length)
  // Both allow what starts with the command, not only the command.
  const repeats =
    command !== undefined && (scope === `${command} commands` || scope === `commands that start with \`${command}\``)
  return `Always allow ${repeats ? "commands like this" : scope}`
}
