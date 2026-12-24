import { SettingButton } from "@veynode/chat"
import { useMode } from "@veynode/navigation/react"
import type { Agent } from "@veynode/protocol"
import { Picker } from "@veynode/ui"
import { ChevronDownIcon } from "lucide-react"

import { useAppNavigator } from "../navigation"
import { AgentIcon } from "./AgentIcon"

export type AgentPickerProps = {
  agents: Agent[]
  value: Agent
  onChange: (id: string) => void
  /** Whether there are more to get. */
  hasStore: boolean
}

/** Which of a computer's agents a new chat is with, at the end of the line under the composer. Later it is in its menu. */
export function AgentPicker({ agents, value, onChange, hasStore }: AgentPickerProps) {
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  return (
    <Picker
      title="Work with"
      button={<SettingButton className="gap-1.5" aria-label={`Agent: ${value.name}`} />}
      choices={agents.map(({ id, name }) => ({ id, name, icon: <AgentIcon agent={id} /> }))}
      value={value.id}
      onChoose={onChange}
      more={hasStore ? [{ name: "More agents", onClick: () => navigator.openOverlay("store") }] : []}
      side="top"
      align="end"
      className="w-52"
    >
      <AgentIcon agent={value.id} size={16} />
      {/* A phone has no room for the name beside the settings, and the composer has it. */}
      {!phone && (
        <>
          <span className="truncate">{value.name}</span>
          <ChevronDownIcon />
        </>
      )}
    </Picker>
  )
}
