import type { WTermOptions } from "@wterm/dom"

type Core = Exclude<WTermOptions["core"], undefined>
/** What is in each row, as a number, and the id it goes by. */
export type Rows = { keys: number[]; ids: number[] }

/**
 * Tells wterm which rows a program has only moved, as it does when it scrolls: those keep their elements. Ghostty's
 * core does not say so, and all of them would be built and laid out anew, which in a large window takes longer than a
 * frame. Here a row is known by what is in it.
 */
export function tellMovedRows(core: Core): void {
  let known: Rows = { keys: [], ids: [] }
  let cols = 0
  let lastId = 0
  const look = () => {
    const isSame = cols === core.getCols() && known.keys.length === core.getRows()
    cols = core.getCols()
    const keys = Array.from({ length: core.getRows() }, (_, row) =>
      isSame && !core.isDirtyRow(row) ? known.keys[row]! : keyOf(core, row, cols),
    )
    known = { keys, ids: idsOf(known, keys, () => ++lastId) }
  }
  core.getRowId = (row) => {
    // It asks for all of them each time it draws, from the first one on.
    if (row === 0) look()
    return known.ids[row] ?? null
  }
  // One with something else in it has another id.
  core.isRowContentDirty = () => false
}

/** The ids follow the rows: most have moved by as many as the others, and some have stayed, such as a footer. */
export function idsOf(before: Rows, keys: number[], newId: () => number): number[] {
  const by = movedBy(before.keys, keys)
  const taken = new Set<number>()
  const take = (from: number, key: number) => {
    if (before.keys[from] !== key || taken.has(from)) return undefined
    taken.add(from)
    return before.ids[from]
  }
  const moved = keys.map((key, row) => take(row + by, key))
  return keys.map((key, row) => moved[row] ?? take(row, key) ?? newId())
}

/** By how many rows most of them came up. Only those that are there once say so: others are blank, or lines. */
function movedBy(before: number[], keys: number[]): number {
  const places = new Map<number, number>()
  before.forEach((key, row) => places.set(key, places.has(key) ? -1 : row))
  const votes = new Map<number, number>()
  let most = 0
  keys.forEach((key, row) => {
    const from = places.get(key) ?? -1
    if (from < 0 || from === row) return
    const by = from - row
    votes.set(by, (votes.get(by) ?? 0) + 1)
    if (votes.get(by)! > (votes.get(most) ?? 0)) most = by
  })
  return most
}

/** 53 bits of all that is drawn of a row. A large window has 20,000 cells, so it does little for each. */
function keyOf(core: Core, row: number, cols: number): number {
  let [a, b] = [0x811c9dc5, 0x9e3779b9]
  const add = (value: number) => {
    a = Math.imul(a ^ value ^ (a >>> 16), 0x85ebca6b)
    b = Math.imul(b ^ value ^ (b >>> 15), 0x5bd1e995)
  }
  const addText = (text: string) => {
    for (let i = 0; i < text.length; i++) add(text.charCodeAt(i))
    add(-1)
  }
  let last: object | undefined
  let link: string | undefined
  let times = 0
  for (let col = 0; col < cols; col++) {
    const cell = core.getCell(row, col)
    // The core has one object for all that are blank.
    if (cell === last) {
      times++
      continue
    }
    if (times > 0) add(times)
    times = 0
    last = cell
    add(cell.char | (cell.flags << 21) | ((cell.width ?? 1) << 29))
    // Of a palette, or any: below zero and above.
    add(cell.fgRgb ?? ~cell.fg)
    add(cell.bgRgb ?? ~cell.bg)
    if (cell.chars !== undefined) addText(cell.chars)
    if (cell.underlineStyle !== undefined && cell.underlineStyle !== "none")
      addText(`${cell.underlineStyle} ${cell.underlineRgb}`)
    if (cell.linkUri !== undefined || link !== undefined) {
      const next = cell.linkUri && `${cell.linkId} ${cell.linkUri}`
      // A long one is on many cells.
      if (next === link) add(-3)
      else addText(next ?? "")
      link = next
    }
    if (cell.spacerHead) add(-2)
  }
  add(times)
  return (a >>> 0) * 0x200000 + (b >>> 11)
}
