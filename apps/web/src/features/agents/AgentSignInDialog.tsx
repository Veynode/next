import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import type { AgentSignIn } from "@veynode/protocol"
import { Action, Actions, Button, DialogDescription, DialogHeader, DialogTitle, Spinner } from "@veynode/ui"
import { SquareTerminalIcon, UserIcon } from "lucide-react"

import { useNode, useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { agentsQuery, signInsQuery } from "./queries"
import { useSessionLink } from "./session-link"

/** The ways to sign in to an agent that was added. The overlay is about `<agent>:<computer>`. */
export const AgentSignInDialog: OverlayComponent = ({ overlay, close }) => {
  const [id = "", computer] = (overlay.param ?? "").split(":")
  const { status } = useNode()
  const { places } = useNodes()
  const place = places.find((one) => placeKey(one) === computer)
  const agent = place?.view.agents.find((one) => one.id === id)
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">
          {agent
            ? `Sign in to ${agent.name}`
            : status === "online"
              ? "This agent is not on that computer any more"
              : "Not connected"}
        </DialogTitle>
      </DialogHeader>
      {place && agent && <Ways place={place} agent={agent} close={close} />}
    </>
  )
}

type WaysProps = { place: Place; agent: { id: string; name: string }; close: () => void }

function Ways({ place, agent: { id, name }, close }: WaysProps) {
  const navigator = useAppNavigator()
  const linkTo = useSessionLink()
  const queries = useQueryClient()
  const { data: ways, error, isPaused } = useQuery(signInsQuery(place, id))
  const signIn = useMutation({
    mutationFn: (way: AgentSignIn) => {
      place.node.forgetSignInPage(id)
      return place.node.request("agent/sign_in", { id, way: way.id })
    },
  })
  const begin = (way: AgentSignIn) =>
    // Not in the options above: who has closed the dialog is not to be taken elsewhere.
    signIn.mutate(way, {
      onSuccess: (terminal) => {
        if (terminal) return navigator.navigate(linkTo(terminal.id))
        void queries.invalidateQueries(agentsQuery(place))
        close()
      },
    })
  const page = place.view.signInPages[id]
  if (signIn.isPending && signIn.variables.place === "browser")
    return (
      <>
        <p className="flex items-center gap-2.5 text-sm text-muted-foreground max-md:text-base">
          <Spinner className="flex-none" />
          {place.isHere ? "Go on in your browser" : `Go on in the browser of ${place.name}`}
        </p>
        {/* It is the same page for whoever has its address: a phone does as well. */}
        {page && !place.isHere && (
          <Button size="lg" render={<a href={page} target="_blank" rel="noreferrer" />} nativeButton={false}>
            Open it here
          </Button>
        )}
      </>
    )
  if (error) return <p className="text-sm wrap-anywhere text-destructive">{error.message}</p>
  if (!ways)
    return isPaused ? <DialogDescription>Not connected</DialogDescription> : <Spinner className="mx-auto my-6" />
  if (ways.length === 0) return <DialogDescription>{name} does not say how. Look at its website.</DialogDescription>
  return (
    <Actions isRead>
      {ways.map((way) => (
        <Action
          key={way.id}
          icon={way.place === "terminal" ? <SquareTerminalIcon /> : <UserIcon />}
          name={way.name}
          detail={way.detail?.replaceAll("`", "")}
          disabled={signIn.isPending}
          onClick={() => begin(way)}
        />
      ))}
    </Actions>
  )
}
