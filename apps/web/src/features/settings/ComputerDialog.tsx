import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogDescription, DialogHeader, DialogTitle, Input, Spinner, toast } from "@veynode/ui"
import { useEffect, useId, useRef, useState } from "react"

import { useNode } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { useShake } from "../../shell/use-shake"

/** Adds a computer: with a code made here for the other one, or with one that was made there. */
export const ComputerDialog: OverlayComponent = ({ close }) => {
  const { computers } = useNode()
  const making = useMutation(nodeMutation("computer/invite"))
  const joining = useMutation({ ...nodeMutation("computer/join"), onSuccess: close })
  const made = making.data?.code
  const busy = making.isPending || joining.isPending
  const [code, setCode] = useState("")
  const [copied, setCopied] = useState(false)
  const id = useId()
  const field = useShake(joining.error)

  // The other computer used the code: it is in the list now.
  const before = useRef(computers)
  const added = made === undefined ? undefined : computers.find((one) => !before.current.some((it) => it.id === one.id))
  useEffect(() => {
    if (added) close()
  }, [added, close])

  const make = () => {
    before.current = computers
    making.mutate({})
  }
  const join = () => {
    if (code.trim() && !busy) joining.mutate({ code })
  }
  const copy = (text: string) =>
    // A page that did not come over HTTPS has no clipboard.
    void (async () => globalThis.navigator.clipboard.writeText(text))().then(
      () => setCopied(true),
      () => toast.error("Could not copy. Select the code instead"),
    )
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">Add a computer</DialogTitle>
        <DialogDescription>Both need Veynode and the same network. Each can then control the other.</DialogDescription>
      </DialogHeader>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          join()
        }}
      >
        {made === undefined ? (
          <>
            <div data-field="" className="flex flex-col gap-1.5">
              <label htmlFor={id} className="text-sm text-muted-foreground">
                Code from the other computer
              </label>
              <Input
                ref={field}
                id={id}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <Button type="submit" size="lg" disabled={!code.trim() || busy}>
              {joining.isPending && <Spinner />}
              Add
            </Button>
            <Button type="button" variant="outline" size="lg" disabled={busy} onClick={make}>
              {making.isPending && <Spinner />}
              Make a code here instead
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Enter this on the other computer, in Settings under Computers. It works once, for ten minutes.
            </p>
            <code className="rounded-lg bg-muted p-3 font-mono text-sm break-all select-all">{made}</code>
            <Button type="button" size="lg" onClick={() => copy(made)}>
              {copied ? "Copied" : "Copy"}
            </Button>
          </>
        )}
      </form>
    </>
  )
}
