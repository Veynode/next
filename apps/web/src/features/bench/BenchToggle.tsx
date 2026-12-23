import { useStackState } from "@veynode/navigation/react"
import { Button } from "@veynode/ui"
import { PanelRightIcon } from "lucide-react"

import { isBench, sessionPagesIn, useAppNavigator } from "../../navigation"

/**
 * Opens the bench and closes it. It is always at the end of the session's title, after its menu. Where the bench covers
 * the session, the bench has one too.
 */
export function BenchToggle({ sessionId }: { sessionId: string }) {
  const navigator = useAppNavigator()
  const { stack } = useStackState()
  const page = stack.find(isBench)
  const toggle = () => {
    if (page) return void navigator.up({ from: page })
    navigator.to(sessionPagesIn(stack).bench, { sessionId })
  }
  return (
    <Button
      variant={page ? "secondary" : "ghost"}
      size="icon"
      className="flex-none"
      aria-label="Bench"
      aria-pressed={page !== undefined}
      onClick={toggle}
    >
      <PanelRightIcon />
    </Button>
  )
}
