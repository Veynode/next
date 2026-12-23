import { heightOf } from "@veynode/virtual-list"
import { px, textIn } from "@veynode/virtual-list/text"

import type { ChatTakeover } from "../model"

/** How high a `TakeoverCard` is, by one that waits and has a note. Undefined for a text that has to be drawn to know. */
export function readTakeover(el: Element) {
  const card = el.querySelector('[data-slot="takeover"]')!
  const [head, note, buttons] = [...card.children] as [Element, Element, Element]
  const [task, said] = [textIn(head), textIn(note)]
  const gap = px(getComputedStyle(card).rowGap)
  const more = gap + heightOf(buttons)
  const around = heightOf(card) - more - gap - heightOf(note) - task.drawn
  return ({ task: what, note, state }: Pick<ChatTakeover, "task" | "note" | "state">): number | undefined => {
    const [first, second] = [task.height(what), note ? said.height(`You said: ${note}`) : 0]
    if (first === undefined || second === undefined) return undefined
    const open = state === "waiting" || state === "later" || state === "active"
    return around + first + (note ? gap + second : 0) + (open ? more : 0)
  }
}
