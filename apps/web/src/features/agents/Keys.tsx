import { useMode } from "@veynode/navigation/react"
import { toast } from "@veynode/ui"
import { useAtom, useSetAtom } from "jotai"

import { nodes } from "../../data/node"
import { useAppNavigator } from "../../navigation"
import { writesAtOnceAtom } from "../../shell/new-chat"
import { sidebarOpenAtom } from "../../shell/sidebar-open"
import { useShortcuts } from "../../shell/use-shortcuts"
import { nextWaiting } from "./next-waiting"
import { useFrontWindow } from "./use-front-window"
import { useOpenSession, useSessionLink } from "./session-link"

/** The shortcuts that work everywhere. It draws nothing. */
export function Keys() {
  const navigator = useAppNavigator()
  const open = useOpenSession()
  const linkTo = useSessionLink()
  const wide = useMode() === "split"
  const [sidebarOpen, setSidebarOpen] = useAtom(sidebarOpenAtom)
  const setWritesAtOnce = useSetAtom(writesAtOnceAtom)
  const startNew = () => {
    setWritesAtOnce(true)
    navigator.to("/new")
  }
  useFrontWindow(startNew)
  useShortcuts({
    "new-chat": startNew,
    "next-waiting": () => {
      const next = nextWaiting(nodes.view().sessions, open)
      if (next === undefined) toast.done("No other chat waits for you")
      else navigator.navigate(linkTo(next))
    },
    sidebar: () => wide && setSidebarOpen(!sidebarOpen),
  })
  return null
}
