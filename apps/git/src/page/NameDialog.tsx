import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, Input, Spinner, toast } from "@veynode/ui"
import { type ReactNode, useState } from "react"

/** Something that gets a name: a new branch or tag, or a branch that has one. */
export type Naming = {
  title: string
  /** Below the title: where it will be. */
  at?: string | undefined
  /** The one it has. */
  name?: string
  /** On the button. */
  verb: string
  onName: (name: string) => Promise<void>
}

/** The dialog that asks for a name, to be put somewhere on the page, and what opens it. */
export function useNaming(): [dialog: ReactNode, ask: (naming: Naming) => void] {
  const [naming, setNaming] = useState<Naming>()
  const [open, setOpen] = useState(false)
  const dialog = (
    <Dialog open={open} onOpenChange={(to) => setOpen(to)}>
      <DialogContent>{naming && <Name naming={naming} onDone={() => setOpen(false)} />}</DialogContent>
    </Dialog>
  )
  const ask = (what: Naming) => {
    setNaming(what)
    setOpen(true)
  }
  return [dialog, ask]
}

function Name({
  naming: { title, at, name: before = "", verb, onName },
  onDone,
}: {
  naming: Naming
  onDone: () => void
}) {
  const [written, setWritten] = useState(before)
  const [refused, setRefused] = useState(false)
  const [busy, setBusy] = useState(false)
  // Git takes no name with spaces.
  const name = written.trim().replace(/\s+/g, "-")
  const isReady = name !== "" && name !== before && !busy
  const submit = () => {
    if (!isReady) return
    setBusy(true)
    onName(name)
      .then(onDone, (error: Error) => {
        setRefused(true)
        toast.error(error.message)
      })
      .finally(() => setBusy(false))
  }
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">{title}</DialogTitle>
        {at !== undefined && <p className="truncate text-sm text-muted-foreground">{at}</p>}
      </DialogHeader>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Input
          placeholder="Name"
          aria-label="Name"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          value={written}
          aria-invalid={refused}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setWritten(e.target.value)
            setRefused(false)
          }}
        />
        <Button type="submit" size="lg" disabled={!isReady}>
          {busy && <Spinner />}
          {verb}
        </Button>
      </form>
    </>
  )
}
