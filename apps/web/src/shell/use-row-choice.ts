import { useChoice, useMediaQuery } from "@veynode/ui"
import type { VirtualListHandle } from "@veynode/virtual-list"
import { type KeyboardEvent, type PointerEvent, useRef } from "react"

/**
 * A long list under the field that searches it: the arrows go through its rows and Enter takes the one they are at, while
 * the focus stays in the field. With nothing but a finger no row is shown as chosen, until somebody presses an arrow.
 */
export function useRowChoice(label: string, ids: readonly string[], onTake: (id: string) => void) {
  const canPoint = useMediaQuery("(any-pointer: fine)")
  const rows = useRef<VirtualListHandle>(null)
  const { chosen, choose, step, field, listId, optionId } = useChoice(ids, canPoint)
  return {
    chosen,
    /** Other words: it begins at the first one again. */
    forget: () => choose(undefined),
    /** For the `onPointerMove` of a row. A list that moves under a mouse that rests does not choose. */
    point: (id: string) => (event: PointerEvent) => {
      if (event.pointerType !== "touch" && (event.movementX !== 0 || event.movementY !== 0)) choose(id)
    },
    /** For the list. */
    list: { ref: rows, choice: { listId, label, chosen, optionId } },
    /** For the field. */
    field: {
      ...field,
      onKeyDown: (event: KeyboardEvent) => {
        const next = step(event)
        if (next !== undefined) return rows.current?.scrollTo(next)
        // The Enter of an input method takes a word: Safari reports it when that has ended, with 229.
        if (event.key !== "Enter" || event.repeat || event.nativeEvent.isComposing || event.keyCode === 229) return
        if (chosen === undefined) return
        event.preventDefault()
        onTake(chosen)
      },
    },
  }
}

/** Where the mouse is, the row is chosen: it needs no look of its own for that. Undefined: not such a list. */
export const chosenLook = (chosen: boolean | undefined): string =>
  chosen === undefined
    ? ""
    : chosen
      ? "bg-muted hover:bg-muted dark:hover:bg-muted"
      : "hover:bg-transparent dark:hover:bg-transparent"
