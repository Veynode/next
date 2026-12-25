import type { WTermOptions } from "@wterm/dom"

type Core = Exclude<WTermOptions["core"], undefined>

/** What a program does first when it draws something again: it goes up to where that began. */
// oxlint-disable-next-line no-control-regex -- Escape sequences are what it looks for.
const FIRST = /^(?:\r|\x1b\[\d*A|\x1b\[[\d;]*m|\x1b\[\?\d+[hl]|\x1b\[[0-2]?K)*/
// oxlint-disable-next-line no-control-regex
const UP = /\x1b\[(\d*)A/g
/** It is no longer than this. */
const FIRST_BYTES = 512

/**
 * Keeps what was printed when the terminal gets another width. Its lines are wrapped anew then, and a prompt that had
 * three rows may have one. The shell does not know that: it goes up by three to draw its prompt again, and clears two
 * rows of what stands before it, with each step of an edge that is dragged. So the prompt gets as many rows as the
 * shell goes up by, once it says how many these are.
 */
export class KeptRows {
  readonly #core: Core
  /** For each row down to the cursor, whether it goes on with the line before it: as the program knows them. */
  #known: boolean[] | undefined

  constructor(core: Core) {
    this.#core = core
  }

  resize(resize: () => void): void {
    const core = this.#core
    if (core.usingAltScreen()) {
      this.#known = undefined
      return resize()
    }
    const { row, col } = core.getCursor()
    // It may be told of several at once, and then still knows how it was before the first.
    this.#known ??= Array.from({ length: row + 1 }, (_, at) => this.#goesOn(at))
    const top = this.#lineAt(row)
    const before = (row - top) * core.getCols() + col
    const line = core.trackPosition?.({ row: core.getScrollbackCount() + top, col: 0 })
    resize()
    const now = line?.resolve()
    line?.dispose()
    if (!now) return
    // Ghostty leaves the cursor at the end of the row before when its own has only blanks up to it, as after `$ `.
    const cols = core.getCols()
    const at = now.row - core.getScrollbackCount() + Math.floor(before / cols)
    if (at >= 0 && at < core.getRows()) core.writeString(goTo(at, before % cols))
  }

  /** Before these are printed, which may be the first ones for the new size. */
  makeRoom(bytes: Uint8Array): void {
    const known = this.#known
    this.#known = undefined
    const core = this.#core
    if (!known || core.usingAltScreen()) return
    const [first] = FIRST.exec(new TextDecoder("latin1").decode(bytes.subarray(0, FIRST_BYTES)))!
    const up = [...first.matchAll(UP)].reduce((sum, [, rows]) => sum + Number(rows || 1), 0)
    // It goes further up than there was a screen, or nowhere.
    if (up === 0 || up >= known.length) return
    const { row, col } = core.getCursor()
    let top = this.#lineAt(row)
    for (let lines = known.slice(-up).filter((goesOn) => !goesOn).length; lines > 0 && top > 0; lines--)
      top = this.#lineAt(top - 1)
    const missing = up - (row - top)
    if (missing === 0) return
    if (missing < 0) return core.writeString(`${goTo(top, 0)}\x1b[${-missing}M${goTo(row + missing, col)}`)
    const last = core.getRows() - 1
    // At the end of the screen there is only room for them when all goes up.
    const over = Math.max(0, row + missing - last)
    core.writeString(
      `${goTo(last, 0)}${"\n".repeat(over)}${goTo(Math.max(0, top - over), 0)}\x1b[${missing}L${goTo(row + missing - over, col)}`,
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

const goTo = (row: number, col: number) => `\x1b[${row + 1};${col + 1}H`
