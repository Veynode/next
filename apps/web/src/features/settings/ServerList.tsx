import { useMutation } from "@tanstack/react-query"
import type { McpServerInfo } from "@veynode/protocol"
import { Button, DropdownMenuItem, Spinner, Switch } from "@veynode/ui"
import { useAtom } from "jotai"
import { PlusIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { AppIcon } from "../../shell/AppIcon"
import { appMicrophonesAtom, microphoneKey } from "../../shell/app-microphones"
import { Empty } from "../../shell/Page"
import { useServerSignIn } from "../../shell/server-sign-in"
import { takeAway } from "../../shell/take-away"
import { PerComputer } from "./PerComputer"
import { Row, RowActions, Rows } from "./Rows"

/** The MCP servers of each computer, which all agents there have. */
export function ServerList() {
  const isOnly = useNodes().places.length === 1
  return (
    <PerComputer action={(place) => <AddTo place={place} label={`Add an MCP server to ${place.name}`} />}>
      {(place) => {
        const { servers } = place.view
        if (servers.length === 0)
          return isOnly ? (
            <Empty title="No MCP servers" />
          ) : (
            <p className="px-3 text-sm text-muted-foreground">No MCP servers</p>
          )
        return (
          <Rows>
            {servers.map((server) => (
              <Server key={server.name} place={place} server={server} />
            ))}
          </Rows>
        )
      }}
    </PerComputer>
  )
}

/** Beside the page's title. Where there are several computers each has its own, beside its name. */
export function AddServer() {
  const [place, ...others] = useNodes().places
  if (place?.view.status !== "online" || others.length > 0) return null
  return <AddTo place={place} label="Add an MCP server" />
}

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

function Server({ place, server }: { place: Place; server: McpServerInfo }) {
  const { isHere, node } = place
  const { name, target, status, error, switchedOff = false } = server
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
