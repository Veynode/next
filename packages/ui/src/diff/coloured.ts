type Look = { color?: string | undefined; fontStyle?: number | undefined }
/** One of a line's pieces. A colour is both themes' in one, so what is drawn follows the page's by itself. */
export type Token = { content: string } & Look

/**
 * The colours of a text, in numbers: as objects, those of 10,000 lines take a page some 50 MB. `starts`: where each line
 * begins, `upTo`: how many pieces there are until it ends, `pieces`: where each ends and which of the `looks` it has.
 */
export type Colours = { looks: Look[]; starts: Uint32Array; upTo: Uint32Array; pieces: Uint32Array }
/** With the text they are of. */
export type Coloured = Colours & { text: string }

/** A line in its pieces; undefined if there is no such line. */
export function tokensOf({ text, looks, starts, upTo, pieces }: Coloured, line: number): Token[] | undefined {
  let at = starts[line]
  if (at === undefined) return undefined
  const tokens: Token[] = []
  for (let i = upTo[line - 1] ?? 0; i < upTo[line]!; i++) {
    const end = pieces[2 * i]!
    tokens.push({ content: text.slice(at, end), ...looks[pieces[2 * i + 1]!] })
    at = end
  }
  return tokens
}

/** All there are. Both themes have a few dozen together. */
const looks: Look[] = []
const known = new Map<string, number>()
function lookOf(look: Look): number {
  const name = `${look.color} ${look.fontStyle}`
  if (!known.has(name)) known.set(name, looks.push(look) - 1)
  return known.get(name)!
}

/** The colours of a text line by line, as they are found. */
export class Colouring {
  #starts: number[] = []
  #upTo: number[] = []
  #pieces: number[] = []

  add(line: { end: number; look: Look }[], start: number): void {
    this.#starts.push(start)
    for (const { end, look } of line) this.#pieces.push(end, lookOf(look))
    this.#upTo.push(this.#pieces.length / 2)
  }

  /** Forgets all but so many of the lines. */
  cut(lines: number): void {
    this.#starts.length = this.#upTo.length = lines
    this.#pieces.length = 2 * (this.#upTo.at(-1) ?? 0)
  }

  get lines(): number {
    return this.#starts.length
  }

  get colours(): Colours {
    const [starts, upTo, pieces] = [this.#starts, this.#upTo, this.#pieces].map((list) => Uint32Array.from(list))
    return { looks, starts: starts!, upTo: upTo!, pieces: pieces! }
  }
}
