import { Button, useCopy } from "@veynode/ui"

/** A recovery code that was just made, for the only time. Its title is up to who shows it. */
export function RecoveryCode({ code, onSaved }: { code: string; onSaved: () => void }) {
  const [copied, copy] = useCopy("Could not copy. Select the code instead")
  return (
    <div className="flex w-full flex-col gap-4">
      <p className="text-center text-sm text-balance text-muted-foreground">
        If you forget your password, only this opens your account again. Keep it in a safe place: it is not shown again.
      </p>
      <code className="rounded-xl bg-muted px-2 py-4 text-center font-mono text-sm font-semibold wrap-anywhere select-all">
        {code}
      </code>
      <div className="flex flex-col gap-1">
        <Button size="lg" onClick={onSaved}>
          I saved it
        </Button>
        <Button variant="ghost" size="lg" onClick={() => void copy(code)}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  )
}
