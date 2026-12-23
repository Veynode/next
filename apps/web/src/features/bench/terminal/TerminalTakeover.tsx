import { useMode, usePage } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"

import { TakeoverNotice } from "../../../shell/TakeoverNotice"

/** Over the terminal in which the agent wants the person to do something: a keyboard would cover it under that. */
export function TerminalTakeover({ session, tabId }: { session: Session; tabId: string }) {
  const { goBack } = usePage()
  const phone = useMode() === "stack"
  if (session.takeover?.terminal?.tabId !== tabId) return null
  // Beside the conversation the person sees how it goes on.
  return <TakeoverNotice session={session} className="mx-3 my-2 flex-none" onSettled={phone ? goBack : undefined} />
}
