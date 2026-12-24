import { Link } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"
import { Button } from "@veynode/ui"

import { useAppNavigator } from "../../navigation"

/**
 * To what a chat waits for, where there is room for one button. A command is seen whole first, in a dialog: nobody says
 * yes to what they do not see. `to`: the address of the chat, where anything else is answered.
 */
export function AnswerButton({ session, to }: { session: Session; to: string }) {
  const navigator = useAppNavigator()
  const { id, title, asking } = session
  if (asking?.command)
    return (
      <Button size="sm" aria-label={`Review: ${title}`} onClick={() => navigator.openOverlay("answer", { param: id })}>
        Review
      </Button>
    )
  return (
    <Button size="sm" aria-label={`Answer: ${title}`} nativeButton={false} render={<Link to={to} />}>
      Answer
    </Button>
  )
}
