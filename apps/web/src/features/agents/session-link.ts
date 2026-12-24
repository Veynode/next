import { useStackState } from "@veynode/navigation/react"
import { useMediaQuery } from "@veynode/ui"
import { getDefaultStore } from "jotai"
import { useCallback, useEffect } from "react"

import { isBench, isSession, sessionPages, useAppNavigator } from "../../navigation"
import { orElse, savedAtom } from "../../shell/use-saved"

/** Whether it was open last. */
const benchOpenAtom = savedAtom("bench-open", orElse<boolean>(false), true)

/** From here on the bench has room beside the chat, with the sidebar open. In less it would cover the chat. */
const ROOM = "(min-width: 1024px)"

const useRoom = () => useMediaQuery(ROOM)

/** The session whose page is open. Not while a computer's screen is over it. */
export function useOpenSession(): string | undefined {
  const page = useStackState().stack.findLast(({ route }) => route.slot === "main")
  return page && isSession(page) ? page.params.sessionId : undefined
}

/** The address of a session. The bench stays as it is from one to the next: open, or closed. */
export function useSessionLink(): (sessionId: string) => string {
  const navigator = useAppNavigator()
  const room = useRoom()
  const { stack } = useStackState()
  // On a phone it is the same function whatever is open: with another one the whole list is drawn again.
  const inSession = useOpenSession() !== undefined && room
  const benchOpen = room && stack.some(isBench)
  return useCallback(
    (sessionId) => {
      // Read when it is needed: a list of chats is not drawn again each time the bench opens or closes.
      const open = room && (inSession ? benchOpen : getDefaultStore().get(benchOpenAtom))
      return navigator.href(open ? sessionPages.bench : sessionPages.session, { sessionId })
    },
    [navigator, room, inSession, benchOpen],
  )
}

/** Goes up from the page of a session that leaves the list, if it is open. */
export function useLeaveSession(): (sessionId: string) => void {
  const navigator = useAppNavigator()
  return (sessionId) => {
    const page = navigator.getState().stack.find((entry) => isSession(entry) && entry.params.sessionId === sessionId)
    if (page) navigator.up({ from: page })
  }
}

/** Keeps whether the bench is open, for the next session that is opened from a page without one. */
export function useKeepBench(open: boolean): void {
  const room = useRoom()
  useEffect(() => {
    if (room) getDefaultStore().set(benchOpenAtom, open)
  }, [room, open])
}
