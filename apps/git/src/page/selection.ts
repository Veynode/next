import { type DiffLine, selectedLines } from "@veynode/ui"

import type { Given } from "./store"

const SIGNS = { add: "+", del: "-", context: " " }

/**
 * These lines of a diff, by their places in it, as the chat gets them: as they are in the file, or, where a change is
 * among them, as a patch has them. `numbered`: the numbers are those of the file as it is now.
 */
export function written(lines: DiffLine[], places: number[], numbered: boolean): Omit<Given, "path"> {
  const chosen = places.map((place) => lines[place]!)
  // Between two that do not follow each other are lines nobody has unfolded.
  const hidden = (i: number) => (i === 0 ? 0 : places[i]! - places[i - 1]! - 1)
  const diff = chosen.some(({ kind }, i) => kind !== "context" || hidden(i) > 0)
  const text = chosen
    .map(({ kind, text }, i) => {
      const before = hidden(i) > 0 ? `@@ ${hidden(i)} unchanged lines @@\n` : ""
      return `${before}${diff ? SIGNS[kind] : ""}${text}`
    })
    .join("\n")
  const numbers = numbered ? chosen.flatMap(({ newNo }) => newNo ?? []) : []
  return { text, ...(numbers.length > 0 && { lines: [numbers[0]!, numbers.at(-1)!] }), ...(diff && { diff }) }
}

type Shown = { path: string; lines: DiffLine[]; numbered: boolean }
/** What each diff on the page is of. */
const shown = new WeakMap<Element, Shown>()

/** For the diff's `ref`: what is selected in it can go to the chat. `path`: on the computer. */
export const showing = (of: Shown) => (diff: HTMLElement | null) => void (diff && shown.set(diff, of))

/** What is selected, file by file. Undefined: nothing of a diff. */
export function readSelection(selection: Range): Given[] | undefined {
  const given = [...document.querySelectorAll('[data-slot="diff"]')].flatMap((diff) => {
    const of = shown.get(diff)
    const places = of && selection.intersectsNode(diff) ? selectedLines(diff, selection) : []
    return of && places.length > 0 ? [{ path: of.path, ...written(of.lines, places, of.numbered) }] : []
  })
  return given.length > 0 ? given : undefined
}
