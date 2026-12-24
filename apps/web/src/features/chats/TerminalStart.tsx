import { useMutation } from "@tanstack/react-query"
import { Action, Actions, Spinner } from "@veynode/ui"

import type { Place } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { AgentIcon } from "../../shell/AgentIcon"
import { useSessionLink } from "../agents/session-link"

/** What a terminal starts with: only its shell, or an agent's own program. */
export function TerminalStart({ place, cwd }: { place: Place; cwd: string | undefined }) {
  const navigator = useAppNavigator()
  const linkTo = useSessionLink()
  const { status, agents } = place.view
  const online = status === "online"
  const start = useMutation({
    ...nodeMutation("terminal/create", place.node),
    onMutate: () => navigator.getState().stack.at(-1)?.key,
    // In place of this page: going back leads to the list. Who has gone elsewhere meanwhile stays there.
    onSuccess: ({ id }, _params, from) => {
      if (navigator.getState().stack.at(-1)?.key === from) navigator.navigate(linkTo(id), { replace: true })
    },
  })
  const row = (name: string, agent?: string) => (
    <Action
      key={name}
      icon={start.isPending && start.variables.agent === agent ? <Spinner /> : <AgentIcon agent={agent} size="row" />}
      name={name}
      disabled={!online || start.isPending}
      onClick={() => start.mutate({ agent, cwd })}
    />
  )
  return (
    <Actions>
      {row("Shell")}
      {agents.flatMap(({ id, name, inTerminal }) => (inTerminal ? [row(name, id)] : []))}
    </Actions>
  )
}
