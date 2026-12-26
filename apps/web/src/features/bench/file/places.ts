import { folded } from "@veynode/protocol/search"

import { MOST, placesIn } from "../../../shell/marks"

/** The lines of a file as they are numbered, to read and to write in: after the end of the last one is another. */
export const linesOf = (text: string): string[] => text.split(/\r?\n/)

/** `line`: its number. `from`: where it begins in that. `nth`: of those in the same line, from 0. */
export type PlaceInFile = { line: number; from: number; nth: number }

/** More than this nobody goes through one by one. */
const MOST_IN_FILE = 10_000

/** Where these letters stand in a file, first to last. `sought` is folded. */
export function placesInFile(lines: string[], sought: string): { places: PlaceInFile[]; more: boolean } {
  const places: PlaceInFile[] = []
  if (!sought) return { places, more: false }
  for (const [i, line] of lines.entries()) {
    if (!folded(line).includes(sought)) continue
    const found = placesIn(line, [sought])
    if (found.length > MOST || places.length + found.length > MOST_IN_FILE) {
      for (const [nth, [from]] of found.slice(0, MOST).entries()) places.push({ line: i + 1, from, nth })
      return { places, more: true }
    }
    for (const [nth, [from]] of found.entries()) places.push({ line: i + 1, from, nth })
  }
  return { places, more: false }
}

/** The first one from there on, or else the first of all. */
export function firstFrom(places: PlaceInFile[], { line, from }: { line: number; from: number }): number {
  return Math.max(
    0,
    places.findIndex((place) => place.line > line || (place.line === line && place.from >= from)),
  )
}
