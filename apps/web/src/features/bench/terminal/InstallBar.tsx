import { useMutation } from "@tanstack/react-query"
import type { Session } from "@veynode/protocol"
import { Button, Notice } from "@veynode/ui"

import { usePlace } from "../../../data/node"
import { nodeMutation } from "../../../data/queries"
import { useAppNavigator } from "../../../navigation"
import { AgentIcon } from "../../../shell/AgentIcon"
import { startWith } from "../../../shell/new-chat"

type InstallBarProps = { sessionId: string; installs: NonNullable<Session["installs"]>; ended: boolean }

/** Over a terminal that is there to install an agent: runs what stands in it, and leads to a chat once that is done. */
export function InstallBar({ sessionId, installs: { agent, name, runs }, ended }: InstallBarProps) {
  const navigator = useAppNavigator()
  const place = usePlace(sessionId)
  const { agents, status } = place.view
  const { mutate, isPending } = useMutation(nodeMutation("terminal/install", place.node))
  const isHere = !runs && agents.some(({ id }) => id === agent)
  return (
    <Notice className="mx-3 my-2">
      <AgentIcon agent={agent} size={20} />
      <span className="min-w-0 flex-1 truncate">
        {runs ? `Installing ${name}…` : isHere ? `${name} is installed` : `Run the command to install ${name}`}
      </span>
      {isHere ? (
        <Button size="sm" onClick={() => startWith(navigator, place, agent)}>
          Start a chat
        </Button>
      ) : (
        <Button
          size="sm"
          busy={isPending || runs === true}
          disabled={status !== "online" || ended}
          // The terminal keeps the keyboard: what installs it may ask something.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => mutate({ sessionId })}
        >
          Run
        </Button>
      )}
    </Notice>
  )
}
