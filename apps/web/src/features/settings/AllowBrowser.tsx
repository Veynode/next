import { useMutation } from "@tanstack/react-query"
import { type OverlayComponent, useStackState } from "@veynode/navigation/react"
import { Button, DialogDescription, DialogHeader, DialogTitle, Spinner } from "@veynode/ui"
import { useEffect, useRef, useState } from "react"

import { useNode, useOwnName } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { AskNumber } from "../../shell/AskNumber"

/** It comes while the person does something else. A press that was meant for that is not an answer. */
const UNSEEN_MS = 500

/** A browser asks whether it may control this computer. `overlay.param`: the number it has to show. */
export const AllowBrowser: OverlayComponent = ({ overlay, close, closing }) => {
  const { status, browsers } = useNode()
  const own = useOwnName().name
  const { overlays } = useStackState()
  const asking = browsers?.asking?.number === overlay.param ? browsers?.asking : undefined
  // It is still named while the dialog leaves.
  const [shown, setShown] = useState(asking)
  if (asking && asking !== shown) setShown(asking)
  const [since] = useState(() => performance.now())
  const { mutate, variables, isPending, isSuccess } = useMutation(nodeMutation("browser/answer"))

  // Answered on another page or in a terminal, or the browser gave up. Only the dialog on top can be closed.
  const isOver = status === "online" && !asking
  useEffect(() => {
    if (isOver) close()
  }, [isOver, overlays, close])

  // Whichever way the person closes it. Said once, also when that fails.
  const refused = closing && !isPending && !isSuccess && variables?.allow !== false ? asking?.number : undefined
  useEffect(() => {
    if (refused !== undefined) mutate({ number: refused, allow: false })
  }, [refused, mutate])

  // What is typed or confirmed while it comes is no answer either: neither button has the focus.
  const words = useRef<HTMLDivElement>(null)
  useEffect(() => words.current?.focus(), [])
  return (
    <>
      <div ref={words} tabIndex={-1} className="flex flex-col gap-6 outline-none">
        <DialogHeader className="pr-10">
          <DialogTitle className="leading-normal">
            {/* The name is what the browser says of itself. */}
            {shown ? <bdi className="block truncate">“{shown.name}”</bdi> : "A browser"} wants to control {own}
          </DialogTitle>
        </DialogHeader>
        <AskNumber number={overlay.param ?? ""} />
        <DialogDescription>
          Allow only if it shows the same number. It can then do everything you can do here.
        </DialogDescription>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="lg" onClick={close}>
          Refuse
        </Button>
        <Button
          size="lg"
          disabled={!asking || isPending || isSuccess}
          onClick={() => {
            if (asking && performance.now() - since > UNSEEN_MS) mutate({ number: asking.number, allow: true })
          }}
        >
          {isPending && <Spinner />}
          Allow
        </Button>
      </div>
    </>
  )
}
