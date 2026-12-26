import type { AgentInfo } from "@veynode/protocol"
import { Button } from "@veynode/ui"

import type { Place } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { startWith } from "../../shell/new-chat"
import { useInstall } from "../agents/use-install"

type KnownAgentButtonProps = { place: Place; agent: AgentInfo; isLarge?: boolean; className?: string }

/** Starts a chat with an agent Veynode knows by itself, or installs it. */
export function KnownAgentButton({ place, agent, isLarge = false, className }: KnownAgentButtonProps) {
  const navigator = useAppNavigator()
  const { install, isInstalling, canInstall } = useInstall(place, agent)
  const { id, name, installed, installs } = agent
  if (!installed && !installs) return <span className="text-sm text-muted-foreground">Not installed</span>
  return (
    <Button
      size={isLarge ? "lg" : "sm"}
      variant={isLarge ? "default" : "outline"}
      className={className}
      aria-label={`${installed ? "Start a chat with" : "Install"} ${name} on ${place.name}`}
      busy={isInstalling}
      disabled={!installed && !canInstall}
      onClick={() => (installed ? startWith(navigator, place, id) : install())}
    >
      {installed ? (isLarge ? "Start a chat" : "Chat") : "Install"}
    </Button>
  )
}
