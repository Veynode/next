import { SettingButton } from "@veynode/chat"
import { HistoryIcon } from "lucide-react"

import type { Place } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { usePastChats } from "./PastChats"

/** The way to the chats an agent has from elsewhere, if there are any. */
export function PastChatsButton({ place, agent }: { place: Place; agent: string }) {
  const navigator = useAppNavigator()
  const { found } = usePastChats(place, agent, 1)
  if (!found?.sessions.length) return null
  return (
    <SettingButton
      className="gap-1.5"
      onClick={() =>
        navigator.openOverlay("history", { param: place.id === undefined ? agent : `${agent}:${place.id}` })
      }
    >
      <HistoryIcon />
      Continue an earlier chat
    </SettingButton>
  )
}
