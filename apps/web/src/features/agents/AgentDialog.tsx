import type { OverlayComponent } from "@veynode/navigation/react"
import { Action, Actions, DialogHeader, DialogTitle } from "@veynode/ui"

import { AgentIcon } from "../../shell/AgentIcon"
import { useSessionOf } from "../../shell/use-session-of"
import { useAgentChoice } from "./use-agent-choice"

/** Which agent goes on with a chat, to choose on a phone. On a wide screen it is a menu in the chat's own. */
export const AgentDialog: OverlayComponent = ({ overlay, close }) => {
  const { session, missing } = useSessionOf(overlay)
  const choice = useAgentChoice(session)
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">
          {choice ? "Agent" : session ? "This computer has no other agent" : missing}
        </DialogTitle>
      </DialogHeader>
      {choice && (
        <Actions>
          {choice.agents.map(({ id, name }) => (
            <Action
              key={id}
              icon={<AgentIcon agent={id} />}
              name={name}
              chosen={id === choice.agent.id}
              disabled={choice.isBusy}
              onClick={() => {
                choice.choose(id)
                close()
              }}
            />
          ))}
        </Actions>
      )}
    </>
  )
}
