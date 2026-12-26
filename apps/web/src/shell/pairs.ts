/** Reads `NAME=value` or `Name: value`, one on each line. Null when a line is neither. */
export function pairsOf(text: string): Record<string, string> | null {
  const pairs: Record<string, string> = {}
  for (const line of text.split("\n")) {
    if (!line.trim()) continue
    const [, name, value] = /^\s*([^\s=:]+)\s*[=:]\s*(.*?)\s*$/.exec(line) ?? []
    if (name === undefined || value === undefined) return null
    pairs[name] = value
  }
  return pairs
}

/** Stands for a value that the page does not know: it stays on the computer. */
const KEPT = "••••••"

/** What the person finds in the field when there are some already. */
export const keptPairs = (names: string[], isRemote: boolean): string =>
  names.map((name) => `${name}${isRemote ? ": " : "="}${KEPT}`).join("\n")

/** What was read of such a field: null for a value that nobody touched. */
export const changedPairs = (pairs: Record<string, string>): Record<string, string | null> =>
  Object.fromEntries(Object.entries(pairs).map(([name, value]) => [name, value === KEPT ? null : value]))
