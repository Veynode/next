import { useMutation } from "@tanstack/react-query"
import { type McpServerInfo, SERVERS_ELSEWHERE_SINCE } from "@veynode/protocol"
import { Button, DropdownMenuItem, DropdownMenuSwitchItem, Spinner, Sticker, Switch } from "@veynode/ui"
import { useAtom } from "jotai"
import { PlusIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { useOnlyControlled } from "../../shell/account"
import { AppIcon } from "../../shell/AppIcon"
import { appMicrophonesAtom, microphoneKey } from "../../shell/app-microphones"
import { useServerSignIn, whyNoSignIn } from "../../shell/server-sign-in"
import { takeAway } from "../../shell/take-away"
import { AddTo, PerComputer } from "./PerComputer"
import { NoRowActions, Row, RowActions, Rows } from "./Rows"

/** The MCP servers of each computer: Git, which is there from the start, and those the person added. */
export const ServerList = () => (
  <PerComputer
    action={(place) => <AddTo place={place} overlay="server" label={`Add an MCP server to ${place.name}`} />}
  >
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

/** It cannot be removed, as nobody could add it again: its program is a part of Veynode. */
function Git({ place }: { place: Place }) {
  const set = useMutation(nodeMutation("config/set", place.node))
  return (
    <Row icon={<Sticker kind="git" size="row" />} name="Git">
      <Switch aria-label="Use Git" checked={place.view.config.git} onCheckedChange={(git) => set.mutate({ git })} />
      <NoRowActions />
    </Row>
  )
}

function Server({ place, server }: { place: Place; server: McpServerInfo }) {
  const { node } = place
  const { name, target, status, error, switchedOff = false, shared = false } = server
  const navigator = useAppNavigator()
  const connect = useMutation(nodeMutation("server/connect", node))
  const set = useMutation(nodeMutation("server/switch", node))
  const share = useMutation(nodeMutation("server/share", node))
  // One that is only controlled uses none. It hears of no others itself, and they use it all the same.
  const isControlled = useOnlyControlled()
  const isUsed = useNodes().places.some((one) => one !== place && !one.isControlled)
  const hasOthers = (isUsed || isControlled) && place.view.protocol >= SERVERS_ELSEWHERE_SINCE
  const { signIn, isPending } = useServerSignIn(place)
  const [microphones, setMicrophones] = useAtom(appMicrophonesAtom)
  const key = microphoneKey(place, name)
  const mayListen = microphones[key]
  const wantsSignIn = status === "sign_in" && !switchedOff
  const whyNot = wantsSignIn ? whyNoSignIn(place) : undefined
  const uses = [
    ...(shared && hasOthers ? ["Open to other computers"] : []),
    ...(mayListen ? ["May use the microphone"] : []),
  ]
  const [problem, reason] =
    status === "failed" ? ["Not working", error] : whyNot !== undefined ? ["Not signed in", whyNot] : []
  return (
    <Row
      icon={<AppIcon place={place} server={name} size="row" />}
      name={<span title={target}>{name}</span>}
      detail={uses.join(" · ")}
      value={status === "connecting" && <Spinner className="size-3.5" />}
      problem={problem}
      reason={reason}
    >
      {wantsSignIn && whyNot === undefined && (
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
        onCheckedChange={(on) => set.mutate({ name, on })}
      />
      <RowActions of={name} wide={hasOthers}>
        {hasOthers && (
          <DropdownMenuSwitchItem checked={shared} onCheckedChange={(on) => share.mutate({ name, on })}>
            Open to agents on other computers
          </DropdownMenuSwitchItem>
        )}
        <DropdownMenuItem onClick={() => navigator.openOverlay("server-edit", { param: `${placeKey(place)} ${name}` })}>
          Edit
        </DropdownMenuItem>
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
