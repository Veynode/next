import type { WTermOptions } from "@wterm/dom"

type Core = Pick<Exclude<WTermOptions["core"], undefined>, "getCell" | "getCols" | "getRows" | "getCursor">

/** How many rows from the first one on a program has written in, or has its cursor in: those below are blank. */
export function usedRows(core: Core): number {
  const cursor = core.getCursor().row
  let last = core.getRows() - 1
  while (last > cursor && isBlank(core, last)) last--
  return last + 1
}

function isBlank(core: Core, row: number): boolean {
  for (let col = 0; col < core.getCols(); col++) {
    const { char, bg, bgRgb, flags } = core.getCell(row, col)
    // Only the colour of a bar, too, is something to see.
    if (char > 32 || flags !== 0 || bgRgb !== undefined || bg !== DEFAULT_COLOR) return false
  }
  return true
}

/** As wterm's cores say that a cell has no colour of its own. */
const DEFAULT_COLOR = 256
