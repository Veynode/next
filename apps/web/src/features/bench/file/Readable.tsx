import type { Session } from "@veynode/protocol"
import { Selectable } from "@veynode/ui"
import type { ReactNode, RefObject } from "react"

import { unsent } from "../../../data/unsent"
import { useTalk } from "../use-talk"

type ReadableProps = {
  session: Session
  path: string
  text: string
  /** What scrolls. */
  area?: RefObject<HTMLDivElement | null>
  children: ReactNode
}

/** A file's text to scroll through. What is selected in it can be copied, or go to the chat: of code whole lines. */
export function Readable({ session, path, text, area, children }: ReadableProps) {
  const talk = useTalk()
  const add = ({ lines }: { lines: readonly [number, number] | undefined }, words: string) => {
    const whole = lines && text.split(/\r?\n/).slice(lines[0] - 1, lines[1])
    unsent.addSelection(session.id, { path, lines, text: whole?.join("\n") ?? words })
    talk.show()
  }
  return (
    <>
      <Selectable
        area={area}
        className="scroll-pb-[var(--stack-inset-bottom,0px)] pb-[calc(var(--stack-inset-bottom,0px)+16px)]"
        inset="var(--stack-inset-bottom,0px)"
        read={(range) => ({ lines: linesOf(range) })}
        // A session that is a terminal has nobody to tell.
        onAdd={session.agent === undefined ? undefined : add}
      >
        {children}
      </Selectable>
      {talk.mark}
    </>
  )
}

const lineAt = (node: Node) =>
  (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-slot="code-line"]')

/** The numbers of the first and the last line, where it is code. */
function linesOf(range: Range): readonly [number, number] | undefined {
  const [start, end] = [lineAt(range.startContainer), lineAt(range.endContainer)]
  if (!start || !end) return undefined
  const [first, last] = [Number(start.dataset.no), Number(end.dataset.no)]
  // Three clicks on a line, or a mouse that went down to the next one, end before its first letter.
  const inLast = range.cloneRange()
  inLast.setStart(end.querySelector('[data-slot="code-text"]')!, 0)
  return [first, last > first && !inLast.toString() ? last - 1 : last]
}
