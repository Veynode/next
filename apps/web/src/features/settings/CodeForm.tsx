import { Button, Input, Spinner } from "@veynode/ui"
import { useId, useState } from "react"

import { useShake } from "../../shell/use-shake"

type CodeFormProps = {
  email: string
  /** What the code is for, on the button. */
  action: string
  isDangerous?: boolean
  busy: boolean
  /** The code was refused. */
  error: Error | null
  onCode: (code: string) => void
  onResend: () => void
  /** Back to the address, where another one can be written. */
  onAnother?: () => void
}

/** The code that was mailed. It goes off by itself with the last digit, but for what cannot be taken back. */
export function CodeForm({
  email,
  action,
  isDangerous = false,
  busy,
  error,
  onCode,
  onResend,
  onAnother,
}: CodeFormProps) {
  const [code, setCode] = useState("")
  const id = useId()
  const field = useShake(error)
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (code.length === 6 && !busy) onCode(code)
      }}
    >
      <div data-field="" className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm wrap-anywhere text-muted-foreground">
          Code sent to {email}
        </label>
        <Input
          ref={field}
          id={id}
          autoFocus
          autoComplete="one-time-code"
          inputMode="numeric"
          enterKeyHint="done"
          className="tracking-widest tabular-nums"
          value={code}
          onChange={(e) => {
            // Pasted with a space in it, or with words around it.
            const next = e.target.value.replace(/\D/g, "").slice(0, 6)
            setCode(next)
            if (next.length === 6 && next !== code && !isDangerous && !busy) onCode(next)
          }}
        />
      </div>
      <Button
        type="submit"
        size="lg"
        variant={isDangerous ? "destructive" : "default"}
        disabled={code.length < 6 || busy}
      >
        {busy && <Spinner />}
        {action}
      </Button>
      <Button type="button" variant="ghost" size="lg" disabled={busy} onClick={onResend}>
        Send a new code
      </Button>
      {onAnother && (
        <Button type="button" variant="ghost" size="lg" className="-mt-3" disabled={busy} onClick={onAnother}>
          Use another email
        </Button>
      )}
    </form>
  )
}
