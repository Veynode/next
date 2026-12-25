import type { Session } from "@veynode/protocol"

import { useAppNavigator } from "../../navigation"
import { openFind, useCanFind } from "../bench/chat/finding"
import { useOpenSession, useSessionLink } from "./session-link"

/** Looks for words in a chat, and opens it for that. Undefined where its computer cannot. */
export function useFind(session: Session | undefined): (() => void) | undefined {
  const navigator = useAppNavigator()
  const open = useOpenSession()
  const linkTo = useSessionLink()
  const canFind = useCanFind(session)
  if (!session || !canFind) return undefined
  return () => {
    openFind(session.id)
    if (open !== session.id) navigator.navigate(linkTo(session.id))
  }
}
