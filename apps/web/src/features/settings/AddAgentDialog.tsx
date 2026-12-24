import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import type { Params } from "@veynode/protocol"
import {
  Button,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Spinner,
  Textarea,
  shake,
  toast,
} from "@veynode/ui"
import { useRef, useState } from "react"

import { useNode, useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { Labeled } from "../../shell/Labeled"
import { useShake } from "../../shell/use-shake"
import { agentsQuery } from "../agents/queries"
import { pairsOf } from "./pairs"

const field = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const

/** Adds a program of the person's own that is an agent, to the computer `overlay.param`. */
export const AddAgentDialog: OverlayComponent = ({ overlay, close }) => {
  const { status } = useNode()
  const { places } = useNodes()
  const place = places.find((one) => placeKey(one) === overlay.param)
  const where = place && places.length > 1 ? ` to ${place.isHere ? "this computer" : place.name}` : ""
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">
          {place
            ? `Add your own agent${where}`
            : status === "online"
              ? "This computer is not in Settings any more"
              : "Not connected"}
        </DialogTitle>
        {place && <DialogDescription>Any program that speaks ACP, the Agent Client Protocol.</DialogDescription>}
      </DialogHeader>
      {place && <AgentForm place={place} close={close} />}
    </>
  )
}

function AgentForm({ place, close }: { place: Place; close: () => void }) {
  const navigator = useAppNavigator()
  const queries = useQueryClient()
  const [name, setName] = useState("")
  const [command, setCommand] = useState("")
  const [variables, setVariables] = useState("")
  const adding = useMutation({
    mutationFn: async (agent: Params<"agent/add">) => {
      // One of this name may be on its way out.
      await place.node.settle()
      await place.node.request("agent/add", agent)
      return (await queries.fetchQuery(agentsQuery(place))).find((one) => one.name === agent.name)
    },
  })
  const nameField = useShake(adding.error)
  const variablesField = useRef<HTMLTextAreaElement>(null)
  const isWhole = name.trim() !== "" && command.trim() !== ""
  const add = () => {
    if (!isWhole || adding.isPending) return
    const env = pairsOf(variables)
    if (!env) {
      toast.error("Variables cannot be read", { sticker: "terminal", detail: "Write one on each line, as NAME=value" })
      return shake(variablesField.current!)
    }
    adding.mutate(
      { name: name.trim(), command: command.trim(), env },
      {
        onSuccess: (agent) => {
          if (agent?.signedIn !== false) return close()
          const param = `${agent.id}:${placeKey(place)}`
          navigator.openOverlay("agent-sign-in", { param, replace: true })
        },
      },
    )
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        add()
      }}
    >
      <Labeled label="Name">
        {(id) => <Input {...field} ref={nameField} id={id} value={name} onChange={(e) => setName(e.target.value)} />}
      </Labeled>
      <Labeled label="Command">
        {(id) => (
          <Input
            {...field}
            id={id}
            placeholder="node /path/to/bridge.js"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
          />
        )}
      </Labeled>
      <Labeled label="Variables">
        {(id) => (
          <Textarea
            {...field}
            ref={variablesField}
            id={id}
            placeholder="API_KEY=…"
            value={variables}
            onChange={(e) => setVariables(e.target.value)}
          />
        )}
      </Labeled>
      <Button type="submit" size="lg" disabled={!isWhole || adding.isPending}>
        {adding.isPending && <Spinner />}
        Add
      </Button>
    </form>
  )
}
