import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import type { Params } from "@veynode/protocol"
import {
  Button,
  CodeBlock,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Spinner,
  Textarea,
  shake,
  toast,
} from "@veynode/ui"
import { type ComponentProps, type ReactNode, useId, useRef, useState } from "react"

import { useNode, useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { useServerSignIn } from "../../shell/server-sign-in"
import { useShake } from "../../shell/use-shake"
import { pairsOf } from "./pairs"

const field: ComponentProps<"input"> = {
  autoCapitalize: "none",
  autoCorrect: "off",
  spellCheck: false,
}

/** Adds an MCP server to a computer: a program there, or an address. */
export const ServerDialog: OverlayComponent = ({ overlay, close }) => {
  const { status } = useNode()
  const { places } = useNodes()
  const place = places.find((one) => placeKey(one) === overlay.param)
  const title = place
    ? `Add an MCP server${places.length > 1 ? ` to ${place.isHere ? "this computer" : place.name}` : ""}`
    : status === "online"
      ? "This computer is not in Settings any more"
      : "Not connected"
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">{title}</DialogTitle>
      </DialogHeader>
      {place && <ServerForm node={place.node} onAdded={close} />}
    </>
  )
}

function ServerForm({ node, onAdded }: { node: Place["node"]; onAdded: () => void }) {
  const [name, setName] = useState("")
  const [target, setTarget] = useState("")
  const [more, setMore] = useState("")
  const remote = /^https?:\/\//i.test(target.trim())

  const adding = useMutation({
    mutationFn: async (server: Params<"server/add">) => {
      // One of this name may be on its way out.
      await node.settle()
      return await node.request("server/add", server)
    },
    onSuccess: onAdded,
  })
  const busy = adding.isPending
  // What the node refuses is a name that is taken.
  const nameField = useShake(adding.error)
  const moreField = useRef<HTMLTextAreaElement>(null)
  const add = () => {
    if (!name.trim() || !target.trim() || busy) return
    const pairs = pairsOf(more)
    if (!pairs) {
      toast.error(`${remote ? "Headers" : "Variables"} cannot be read`, {
        sticker: "server",
        detail: "Write one on each line, as NAME=value",
      })
      return shake(moreField.current!)
    }
    const config = remote ? { url: target.trim(), headers: pairs } : { command: target.trim(), env: pairs }
    adding.mutate({ name: name.trim(), config })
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
      <Labeled label="Command or address">
        {(id) => (
          <Input
            {...field}
            id={id}
            placeholder="npx -y some-server"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        )}
      </Labeled>
      <Labeled label={remote ? "Headers" : "Variables"}>
        {(id) => (
          <Textarea
            ref={moreField}
            id={id}
            placeholder={remote ? "Authorization: Bearer …" : "API_KEY=…"}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={more}
            onChange={(e) => setMore(e.target.value)}
          />
        )}
      </Labeled>
      <Button type="submit" size="lg" disabled={!name.trim() || !target.trim() || busy}>
        {busy && <Spinner />}
        Add
      </Button>
    </form>
  )
}

/** For a service that signs people in only to apps it knows: the person makes one there, and says here which. */
export const ServerClientDialog: OverlayComponent = ({ overlay, close }) => {
  const name = overlay.param ?? ""
  const address = useNode().servers.find((server) => server.name === name)?.needsClient
  const [id, setId] = useState("")
  const [secret, setSecret] = useState("")
  const { signInAs, isPending, error } = useServerSignIn({ onSuccess: close })
  const idField = useShake(error)
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">Sign in to {name}</DialogTitle>
        <DialogDescription>
          This service only lets in apps that it knows. Create one in its developer settings, with the redirect address
          below, and enter its client ID here.
        </DialogDescription>
      </DialogHeader>
      {address !== undefined && <CodeBlock code={address} language="txt" label="Redirect address" />}
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!id.trim() || isPending) return
          signInAs({ name, client: { id, ...(secret.trim() && { secret }) } })
        }}
      >
        <Labeled label="Client ID">
          {(fieldId) => (
            <Input {...field} ref={idField} id={fieldId} value={id} onChange={(e) => setId(e.target.value)} />
          )}
        </Labeled>
        <Labeled label="Client secret, if it has one">
          {(fieldId) => (
            <Input
              {...field}
              id={fieldId}
              type="password"
              autoComplete="off"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
            />
          )}
        </Labeled>
        <Button type="submit" size="lg" disabled={!id.trim() || isPending}>
          {isPending && <Spinner />}
          Sign in
        </Button>
      </form>
    </>
  )
}

function Labeled({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div data-field="" className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {label}
      </label>
      {children(id)}
    </div>
  )
}
