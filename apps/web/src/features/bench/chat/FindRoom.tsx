import { usePage } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"
import { useAtomValue } from "jotai"
import { type CSSProperties, type ReactNode, useEffect, useRef } from "react"

import { useFinder } from "../../../shell/finders"
import { later } from "../../../shell/later"
import { closeFind, findingAtom, openFind, useCanFind } from "./finding"

const FindInTalk = later(async () => (await import("./FindInTalk")).FindInTalk, null)

/** Under a title bar that lies over the talk, or at its very top. */
const above = { "--above": "var(--title-inset, 0px)" } as CSSProperties
const withBar = { "--title-inset": "calc(var(--above) + var(--find-bar))" } as CSSProperties

/** Around the room of a chat: the bar that looks for words in it lies over the start of the talk. */
export function FindRoom({ session, children }: { session: Session; children: ReactNode }) {
  const { id: sessionId } = session
  const { active } = usePage()
  const box = useRef<HTMLDivElement>(null)
  const finding = useAtomValue(findingAtom).get(sessionId)
  const canFind = useCanFind(session)
  useFinder(box, active && canFind, session.parentSessionId === undefined, () => openFind(sessionId))

  // It is closed when the person comes back to the chat.
  const isHere = useRef(false)
  useEffect(() => {
    isHere.current = true
    return () => {
      isHere.current = false
      // While it is developed, React takes each page away once and puts it back.
      queueMicrotask(() => isHere.current || closeFind(sessionId))
    }
  }, [sessionId])
  return (
    <div
      ref={box}
      className="relative flex min-h-0 flex-1 flex-col [--find-bar:40px] max-md:[--find-bar:48px]"
      style={above}
    >
      <div className="contents" style={finding && withBar}>
        {children}
      </div>
      {finding && <FindInTalk key={finding.id} session={session} finding={finding} box={box} />}
    </div>
  )
}
