import { useStackState } from "@veynode/navigation/react"
import { Button } from "@veynode/ui"
import { PanelRightIcon } from "lucide-react"

import { isBench, sessionPages, useAppNavigator } from "../../navigation"
import { TabCount } from "./TabCount"
import { useTabCount } from "./use-tabs"

/**
 * Opens the bench and closes it. It is always at the end of the session's title, after its menu. Where the bench covers
 * the session, the bench has one too. It says how many tabs are there, if there are any. It has no ground while the bench
 * is open: the title lies over the talk, and a grey one would cover the bubbles.
 */
export function BenchToggle({ sessionId }: { sessionId: string }) {
  const navigator = useAppNavigator()
  const { stack } = useStackState()
  const count = useTabCount(sessionId)
  const page = stack.find(isBench)
  const toggle = () => {
    if (page) return void navigator.up({ from: page })
    navigator.to(sessionPages.bench, { sessionId })
  }
  return (
    <Button
      variant="ghost"
      size="icon"
      className="flex-none"
      aria-label={count > 0 ? `Bench, ${count} ${count === 1 ? "tab" : "tabs"}` : "Bench"}
      aria-pressed={page !== undefined}
      onClick={toggle}
    >
      {count > 0 ? <TabCount count={count} /> : <PanelRightIcon />}
    </Button>
  )
}
