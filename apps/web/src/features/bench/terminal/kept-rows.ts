import type { WTermOptions } from "@wterm/dom"

type Core = Exclude<WTermOptions["core"], undefined>

/** How a program begins that draws something again: it goes to where that is, and may clear the rows on its way. */
// oxlint-disable-next-line no-control-regex -- Escape sequences are what it looks for.
const WAY = /^(?:\r|\n|\x1b\[\d*[AB]|\x1b\[[\d;]*m|\x1b\[\?\d+[hl]|\x1b\[[0-2]?K)*/
// oxlint-disable-next-line no-control-regex
const STEP = /\n|\x1b\[(\d*)([AB])/g
/** It is no longer than this. */
const WAY_BYTES = 2048

/** The screen before its width changed. `goesOn`: whether a row goes on with the line in the one before it. */
type Known = { goesOn: boolean[]; row: number; cells: number }

/**
 * Keeps what was printed when the terminal gets another width. Its lines are wrapped anew then, and a prompt that had
 * three rows may have one. The shell does not know that: it goes up by three to draw its prompt again, and clears two
 * rows of what stands before it, with each step of an edge that is dragged. So the prompt gets as many rows as the
 * shell goes up by, once it does. Until then nothing is written: a program may be in the middle of a sequence.
 */
export class KeptRows {
  readonly #core: Core
  /** As the program knows it. */
  #known: Known | undefined

  constructor(core: Core) {
    this.#core = core
  }

  /** Before the terminal gets another size. The program may hear of several at once: it knows how it was before them. */
  willResize(): void {
    const core = this.#core
    if (core.usingAltScreen()) this.#known = undefined
    else if (!this.#known) {
      const { row, col } = core.getCursor()
      const goesOn = Array.from({ length: core.getRows() }, (_, at) => this.#goesOn(at))
      let top = row
      while (goesOn[top]) top--
      // Of a line that begins above the screen nobody knows how much is there.
      if (top >= 0) this.#known = { goesOn, row, cells: (row - top) * core.getCols() + col }
    }
  }

  /** Before these are printed, which may be the first ones for the new size. */
  makeRoom(bytes: Uint8Array): void {
    const known = this.#known
    this.#known = undefined
    const core = this.#core
    if (!known || core.usingAltScreen()) return
    const [way] = WAY.exec(new TextDecoder("latin1").decode(bytes.subarray(0, WAY_BYTES)))!
    let [down, lowest] = [0, 0]
    for (const [, rows, to] of way.matchAll(STEP)) {
      down += to === "A" ? -Number(rows || 1) : Number(rows || 1)
      lowest = Math.max(lowest, down)
    }
    // It draws from the start of a line on, or it does something else.
    const start = known.row + down
    if (down >= 0 || start < 0 || known.goesOn[start]) return
    const { row: at, col } = core.getCursor()
    let top = this.#lineAt(at)
    // Ghostty may leave the cursor a row too high in its line.
    const row = top + Math.floor(known.cells / core.getCols())
    for (let one = known.row; one > start && top > 0; one--) if (!known.goesOn[one]) top = this.#lineAt(top - 1)
    if (this.#goesOn(top)) return
    const missing = -down - (row - top)
    // It may know the new width, and go up by the rows there are now: then none is too many.
    if (missing < 0 && at + down >= 0 && !this.#goesOn(at + down)) return
    const last = core.getRows() - 1
    // At the end of the screen there is only room for them when all goes up.
    const over = Math.max(0, row + missing + lowest - last)
    const change = missing < 0 ? `\x1b[${-missing}M` : missing > 0 ? `\x1b[${missing}L` : ""
    if (over > top) return
    core.writeString(
      `${over > 0 ? goTo(last) + "\n".repeat(over) : ""}${goTo(top - over)}${change}${goTo(row + missing - over, col)}`,
    )
  }

  #goesOn(row: number): boolean {
    return this.#core.getRowMetadata?.(row)?.continuesPrevious === true
  }

  /** The first row of the line that this one belongs to. */
  #lineAt(row: number): number {
    while (row > 0 && this.#goesOn(row)) row--
    return row
  }
}

const goTo = (row: number, col = 0) => `\x1b[${row + 1};${col + 1}H`
