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
