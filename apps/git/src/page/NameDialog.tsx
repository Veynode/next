import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, Input, Spinner, Textarea, toast } from "@veynode/ui"
import { type ReactNode, useState } from "react"

/** Something that gets a name: a new branch or tag, or a branch that has one. Or a commit, which gets a message. */
export type Naming = {
  title: string
  /** Below the title: where it will be. */
  at?: string | undefined
  /** The one it has. */
  name?: string
  /** It is a message, of as many lines as one likes. */
  text?: true
  /** The one it has will do. */
  asIs?: true
  /** On the button. */
  verb: string
  onName: (name: string) => Promise<unknown>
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
  naming: { title, at, name: before = "", text, asIs, verb, onName },
  onDone,
}: {
  naming: Naming
  onDone: () => void
}) {
  const [written, setWritten] = useState(before)
  const [refused, setRefused] = useState(false)
  const [busy, setBusy] = useState(false)
  // Git takes no name with spaces.
  const name = text ? written.trim() : written.trim().replace(/\s+/g, "-")
  const isReady = name !== "" && (asIs || name !== before) && !busy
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
        {text ? (
          <Textarea
            className="max-h-[40dvh]"
            aria-label="Commit message"
            value={written}
            onChange={(e) => setWritten(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return
              e.preventDefault()
              submit()
            }}
          />
        ) : (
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
        )}
        <Button type="submit" size="lg" disabled={!isReady}>
          {busy && <Spinner />}
          {verb}
        </Button>
      </form>
    </>
  )
}
