import { cn } from "cn"
import { type CSSProperties, type ReactNode, type RefObject, useRef } from "react"

import { useSelected } from "../hooks/use-selected"
import { SelectionBar } from "./selection-bar"
import { toast } from "./toast"

type SelectedTextProps<What> = {
  /** What scrolls, with the text in it. This goes beside it, in what is as large. */
  box: RefObject<HTMLElement | null>
  /** What there is to know of a selection besides its words. Undefined: there is nothing to do with it. */
  read: (range: Range) => What | undefined
  /** Without it there is no conversation. */
  onAdd?: ((what: What, text: string) => void) | undefined
  /** Without it there is nowhere to ask on the side. */
  onAside?: ((what: What, text: string) => void) | undefined
  /** How much of its head and its foot something else covers, as lengths in CSS. */
  inset: Pick<CSSProperties, "top" | "bottom">
}

/** What can be done with the text that is selected in a box, over it. */
export function SelectedText<What>({ box, read, onAdd, onAside, inset }: SelectedTextProps<What>) {
  const room = useRef<HTMLDivElement>(null)
  const selected = useSelected(box, room, read)
  const letGo = () => document.getSelection()?.removeAllRanges()
  const give = (to: typeof onAdd) =>
    to &&
    selected &&
    (() => {
      // First, or Safari takes the caret out of the field that gets the focus with it.
      letGo()
      to(selected.what, selected.text)
    })
  return (
    <div ref={room} className="pointer-events-none absolute inset-0 *:pointer-events-auto" style={inset}>
      {selected && (
        <SelectionBar
          at={selected.at}
          onCopy={() => {
            if (document.execCommand("copy")) letGo()
            else toast.error("Could not copy")
          }}
          onAdd={give(onAdd)}
          onAside={give(onAside)}
        />
      )}
    </div>
  )
}

type SelectableProps<What> = Pick<SelectedTextProps<What>, "read" | "onAdd"> & {
  /** The classes of what scrolls. */
  className?: string | undefined
  /** How much of its foot something else covers, as a length in CSS. */
  inset: string
  children: ReactNode
}

/** A text to scroll through. What is selected in it can be copied, or go to the chat. */
export function Selectable<What>({ className, read, onAdd, inset, children }: SelectableProps<What>) {
  const box = useRef<HTMLDivElement>(null)
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* `relative`: what is only for a screen reader scrolls along, and does not make the page longer. */}
      <div ref={box} className={cn("relative min-h-0 flex-1 overflow-y-auto", className)}>
        {children}
      </div>
      <SelectedText box={box} read={read} onAdd={onAdd} inset={{ bottom: inset }} />
    </div>
  )
}
