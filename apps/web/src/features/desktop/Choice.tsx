import { Button, toast } from "@veynode/ui"
import { type ReactNode, useState } from "react"

export function Group({ title, className = "", children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs text-muted-foreground">{title}</h3>
      <div className={`grid gap-1.5 ${className || "grid-cols-2 sm:grid-cols-3"}`}>{children}</div>
    </section>
  )
}

type ChoiceProps = { name: string; hint: string; disabled?: boolean; onClick: () => void }

export function Choice({ name, hint, disabled, onClick }: ChoiceProps) {
  return (
    <Button
      data-wide
      variant="secondary"
      className="h-auto min-w-0 flex-col items-start gap-0 px-3 py-1.5"
      disabled={disabled}
      onClick={onClick}
    >
      <span className="max-w-full truncate">{name}</span>
      <span className="max-w-full truncate text-xs font-normal text-muted-foreground">{hint}</span>
    </Button>
  )
}

/** For what takes a moment. `done` when it went well, and else the person is told why not and can choose again. */
export function useWork(done: () => void) {
  const [busy, setBusy] = useState(false)
  const act = (work: () => Promise<unknown>) => {
    setBusy(true)
    const ended = () => {
      setBusy(false)
      done()
    }
    work().then(ended, (error: Error) => {
      setBusy(false)
      // The browser's own words are for programmers. Only the clipboard has any here.
      toast.error(error instanceof DOMException ? "This browser does not let Veynode use the clipboard" : error.message)
    })
  }
  return { busy, act }
}
