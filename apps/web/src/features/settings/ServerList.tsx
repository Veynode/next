import { useMutation } from "@tanstack/react-query"
import { EDIT_SERVER_PROTOCOL, type McpServerInfo } from "@veynode/protocol"
import { Button, DropdownMenuItem, Spinner, Sticker, Switch } from "@veynode/ui"
import { useAtom } from "jotai"
import { PlusIcon } from "lucide-react"

import { type Place, placeKey } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { AppIcon } from "../../shell/AppIcon"
import { appMicrophonesAtom, microphoneKey } from "../../shell/app-microphones"
import { useServerSignIn } from "../../shell/server-sign-in"
import { takeAway } from "../../shell/take-away"
import { PerComputer } from "./PerComputer"
import { NoRowActions, Row, RowActions, Rows } from "./Rows"

/** The MCP servers of each computer: Git, which is there from the start, and those the person added. */
export const ServerList = () => (
  <PerComputer action={(place) => <AddTo place={place} label={`Add an MCP server to ${place.name}`} />}>
    {(place) => (
      <Rows>
        <Git place={place} />
        {place.view.servers.map((server) => (
          <Server key={server.name} place={place} server={server} />
        ))}
      </Rows>
    )}
  </PerComputer>
)

/** Beside the page's title. The Marketplace has the way to one's own too. */
export function OpenApps() {
  const navigator = useAppNavigator()
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Get more Apps"
      title="Get more Apps"
      onClick={() => navigator.openOverlay("store", { param: "apps" })}
    >
      <PlusIcon />
    </Button>
  )
}

/** A server of one's own, where there are several computers: beside the name of each. */
function AddTo({ place, label }: { place: Place; label: string }) {
  const navigator = useAppNavigator()
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={() => navigator.openOverlay("server", { param: placeKey(place) })}
    >
      <PlusIcon />
    </Button>
  )
}

/** It cannot be removed, as nobody could add it again: its program is a part of Veynode. */
function Git({ place }: { place: Place }) {
  const set = useMutation(nodeMutation("own_app/set", place.node))
  return (
    <Row icon={<Sticker kind="git" size="row" />} name="Git">
      <Switch
        aria-label="Use Git"
        checked={place.view.ownApps.git}
        disabled={set.isPending}
        onCheckedChange={(installed) => set.mutate({ app: "git", installed })}
      />
      <NoRowActions />
    </Row>
  )
}

function Server({ place, server }: { place: Place; server: McpServerInfo }) {
  const { isHere, node } = place
  const { name, target, status, error, switchedOff = false } = server
  const navigator = useAppNavigator()
  const connect = useMutation(nodeMutation("server/connect", node))
  const set = useMutation(nodeMutation("server/switch", node))
  const { signIn, isPending } = useServerSignIn()
  const [microphones, setMicrophones] = useAtom(appMicrophonesAtom)
  const key = microphoneKey(place, name)
  const mayListen = microphones[key]
  const wantsSignIn = status === "sign_in" && !switchedOff
  // A sign-in ends at an address of that computer's own.
  const [problem, reason] =
    status === "failed"
      ? ["Not working", error]
      : wantsSignIn && !isHere
        ? ["Not signed in", `Open Veynode on ${place.name} itself to sign in.`]
        : []
  return (
    <Row
      icon={<AppIcon place={place} server={name} size="row" />}
      name={<span title={target}>{name}</span>}
      detail={mayListen ? "May use the microphone" : undefined}
      value={status === "connecting" && <Spinner className="size-3.5" />}
      problem={problem}
      reason={reason}
    >
      {wantsSignIn && isHere && (
        <Button
          size="sm"
          variant="outline"
          aria-label={`Sign in to ${name}`}
          disabled={isPending}
          onClick={() => signIn(server)}
        >
          Sign in
        </Button>
      )}
      <Switch
        aria-label={`Agents can use ${name}`}
        checked={!switchedOff}
        disabled={set.isPending}
        onCheckedChange={(on) => set.mutate({ name, on })}
      />
      <RowActions of={name}>
        {place.view.protocol >= EDIT_SERVER_PROTOCOL && (
          <DropdownMenuItem
            onClick={() => navigator.openOverlay("server-edit", { param: `${placeKey(place)} ${name}` })}
          >
            Edit
          </DropdownMenuItem>
        )}
        {!switchedOff && <DropdownMenuItem onClick={() => connect.mutate({ name })}>Connect again</DropdownMenuItem>}
        {mayListen !== undefined && (
          <DropdownMenuItem onClick={() => setMicrophones({ ...microphones, [key]: !mayListen })}>
            {mayListen ? "Block microphone" : "Allow microphone"}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem variant="destructive" onClick={() => takeAway("server", name, name, node)}>
          Remove from all agents
        </DropdownMenuItem>
      </RowActions>
    </Row>
  )
}
