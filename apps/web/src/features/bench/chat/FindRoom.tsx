import { usePage } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"
import { useAtomValue } from "jotai"
import { createContext, type ReactNode, type RefObject, useContext, useEffect, useRef } from "react"

import { useFinder } from "../../../shell/finders"
import { later } from "../../../shell/later"
import { closeFind, findingAtom, openFind, useCanFind } from "./finding"

const FindInTalk = later(async () => (await import("./FindInTalk")).FindInTalk, null)

const BoxContext = createContext<RefObject<HTMLElement | null>>({ current: null })

/** Around the room of a chat, which can be looked through: the bar for that is `FindInstead`. */
export function FindRoom({ session, children }: { session: Session; children: ReactNode }) {
  const { id: sessionId } = session
  const { active } = usePage()
  const box = useRef<HTMLDivElement>(null)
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
    <div ref={box} className="relative flex min-h-0 flex-1 flex-col">
      <BoxContext value={box}>{children}</BoxContext>
    </div>
  )
}

/** The bar, while the person looks for something: it takes the place of all that comes after it in the composer. */
export function FindInstead({ session }: { session: Session }) {
  const box = useContext(BoxContext)
  const finding = useAtomValue(findingAtom).get(session.id)
  return finding && <FindInTalk key={finding.id} session={session} finding={finding} box={box} />
}
