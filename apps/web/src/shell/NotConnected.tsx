import { Button, Input, Spinner, Sticker, Terminal } from "@veynode/ui"
import { useState } from "react"

import { keyIn, openWith } from "../data/link-key"
import { useNode, useOwnName } from "../data/node"
import type { Place } from "../data/nodes"
import { HomeButton, Lost } from "./Lost"
import { Empty } from "./Page"
import { useWhyMissing } from "./use-session-of"

type Step = { what: string; command: string }

/** From nothing to a node that runs. In development `vn` may be an installed one, which this page does not ask. */
const STEPS: Step[] = import.meta.env.DEV
  ? [{ what: "Run this in a terminal, and leave it open", command: "bun run dev:node" }]
  : [
      { what: "Install it once, in a terminal", command: "npm install -g @veynode/cli" },
      { what: "Or without npm", command: "curl -fsSL https://veynode.com/next/install.sh | sh" },
      { what: "Then start it, and leave the terminal open", command: "vn" },
    ]

/**
 * Whether this computer's node is not there, and was not since the page came: it may never have been started. Or it is
 * there, and does not let this browser in.
 */
export function useNeverStarted(): boolean {
  const { status, name } = useNode()
  // It has a name as soon as it was heard of.
  return status === "locked" || (status === "offline" && name === "")
}

/** In a browser that does not have the node's key. An app in the Dock has no address bar to open the link in. */
function Unlock() {
  const [address, setAddress] = useState("")
  const key = keyIn(address)
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-6 px-4 py-6">
      <Sticker kind="laptop" size={88} />
      <h2 className="text-center text-xl font-semibold">Open this page with vn</h2>
      <div className="flex w-full flex-col gap-1.5">
        <p className="px-3 text-sm text-muted-foreground">
          Run this in a terminal, and open the address it prints. This browser then remembers it
        </p>
        <Terminal command="vn" output="" />
      </div>
      <form
        className="flex w-full gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (key !== undefined) openWith(key)
        }}
      >
        <div data-field="" className="min-w-0 flex-1">
          <Input
            aria-label="The address that vn printed"
            placeholder="Or paste it here"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={key === undefined}>
          Open
        </Button>
      </form>
    </div>
  )
}

/** The first thing a person sees who has not started Veynode yet: how to. It goes by itself when the node is there. */
export function StartVeynode() {
  const { name } = useOwnName()
  if (useNode().status === "locked") return <Unlock />
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-6 px-4 py-6">
      <Sticker kind="laptop" size={88} />
      <h2 className="text-center text-xl font-semibold">Start Veynode on {name}</h2>
      <ul className="flex w-full flex-col gap-4">
        {STEPS.map(({ what, command }) => (
          <li key={command} className="flex flex-col gap-1.5">
            <p className="px-3 text-sm text-muted-foreground">{what}</p>
            <Terminal command={command} output="" />
          </li>
        ))}
      </ul>
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner />
        This page connects as soon as it runs
      </p>
    </div>
  )
}

type NotConnectedProps = {
  /** Whose node it is. Without a word it is that of the computer the page comes from. */
  place?: Place
  /** It is what the person came for, not something beside it: there is room to say how Veynode is started. */
  main?: boolean
}

/** In place of what only a computer's node can tell. */
export function NotConnected({ place, main = false }: NotConnectedProps) {
  const own = useNode().status
  const ownName = useOwnName().name
  const neverStarted = useNeverStarted()
  // Without the node of the one the page comes from there is no way to another one's.
  const other = own === "online" && place?.id !== undefined ? place : undefined
  const name = other?.name ?? ownName
  const status = other?.view.status ?? own
  if (main && neverStarted) return <StartVeynode />
  if (status === "connecting")
    return (
      <div className="grid flex-1 place-items-center">
        <Spinner />
      </div>
    )
  const [title, detail] =
    status === "outdated"
      ? [`This page and Veynode on ${name} are different versions`, "Update Veynode, then reload."]
      : status === "locked"
        ? ["This browser does not know Veynode's key yet", "Run vn in a terminal, and open the address it prints."]
        : [
            `Veynode is not running on ${name}${other ? ", or it cannot be reached" : ""}`,
            "This page connects as soon as it is.",
          ]
  return main ? <Lost mood="inactive" title={title} detail={detail} /> : <Empty title={`${title}. ${detail}`} />
}

/** In place of a chat that is in no list. */
export function NoChat({ main = false }: { main?: boolean }) {
  const missing = useWhyMissing()
  if (useNode().status !== "online") return <NotConnected main={main} />
  if (missing !== undefined)
    return main ? (
      <Lost mood="observing" title={missing}>
        <HomeButton />
      </Lost>
    ) : (
      <Empty title={missing} />
    )
  return (
    <div className="grid flex-1 place-items-center">
      <Spinner />
    </div>
  )
}
