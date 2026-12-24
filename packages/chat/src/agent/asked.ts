/** What the person is writing a name of: a command after a slash, or what goes along after an @. */
export type Asked = {
  sign: "/" | "@"
  /** What stands there of the name, in small letters. */
  words: string
  /** The slash is the first sign: the agent runs the command. Elsewhere it only reads its name. */
  first: boolean
  /** Where it is, with its sign. */
  from: number
  to: number
}

const COMMAND = /^\/(\S*)$/
/** Not of a path. */
const NAME = /\s\/([a-z][\w:-]*)$/i
/** Not in an address, nor in a path such as `node_modules/@types`. */
const MENTION = /(?:^|[^\w@./-])@([^\s@"]*)$/

/** Undefined: the caret is not in such a name. */
export function askedAt(text: string, caret: number): Asked | undefined {
  const before = text.slice(0, caret)
  const command = COMMAND.exec(before)
  const found = command ?? NAME.exec(before) ?? MENTION.exec(before)
  if (!found) return undefined
  const words = found[1]!
  const from = caret - words.length - 1
  const rest = /^[\w./:-]*/.exec(text.slice(caret))![0]
  return {
    sign: text[from] as Asked["sign"],
    words: (words + rest).toLowerCase(),
    first: command !== null,
    from,
    to: caret + rest.length,
  }
}

/** A path as Claude Code has it after an @. */
export const pathMention = (path: string) => (/\s/.test(path) ? `@"${path}"` : `@${path}`)

/** The command after a `!` at the start, which the person runs themselves. Empty for the sign alone. */
export const shellIn = (text: string) => /^!([\s\S]*)$/.exec(text)?.[1]?.trim()
