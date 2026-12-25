import { Button, Input, Spinner, Sticker, Terminal } from "@veynode/ui"
import { useState } from "react"

import { hasKey, keyIn, openWith } from "../data/link-key"
import { useNode, useOwnName } from "../data/node"
import { InstallSteps } from "./InstallSteps"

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
            data-quiet=""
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

/**
 * The first thing a person sees who has not started Veynode yet: how to. Who had it running before needs no more than
 * its command. It goes by itself when the node is there.
 */
export function StartVeynode() {
  const { name } = useOwnName()
  const [wasThere, setWasThere] = useState(hasKey)
  if (useNode().status === "locked") return <Unlock />
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-6 px-4 py-6">
      <Sticker kind="laptop" size={88} />
      <h2 className="text-center text-xl font-semibold">Start Veynode on {name}</h2>
      <InstallSteps onlyStart={wasThere} />
      {/* The key stays when Veynode goes. */}
      {wasThere && (
        <Button variant="ghost" onClick={() => setWasThere(false)}>
          How to install it
        </Button>
      )}
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner />
        This page connects as soon as it runs
      </p>
    </div>
  )
}
