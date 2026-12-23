import { useMode } from "@veynode/navigation/react"

import { useAppNavigator } from "../../navigation"
import { useSessionLink } from "../agents/session-link"

/** The address of a session from here. On a phone it is the one under Overview, so that Back leads here again. */
export function useLinkFromOverview(): (sessionId: string) => string {
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  const linkTo = useSessionLink()
  return phone ? (sessionId) => navigator.href("/overview/s/$sessionId", { sessionId }) : linkTo
}
