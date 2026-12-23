import { Button, Input } from "@veynode/ui"
import { RotateCwIcon, XIcon } from "lucide-react"
import { type Ref, useState } from "react"

/** Without what everybody knows: a browser shows an address so too. */
const shortOf = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/^([^/?#]+)\/$/, "$1")

export function AddressBar({
  ref,
  url,
  isLoading,
  onGo,
  onReload,
  onStop,
}: {
  ref: Ref<HTMLInputElement>
  url: string
  isLoading: boolean
  onGo: (written: string) => void
  onReload: () => void
  onStop: () => void
}) {
  const [written, setWritten] = useState<string>()
  return (
    <form
      className="relative min-w-0 flex-1"
      onSubmit={(e) => {
        e.preventDefault()
        if (!written?.trim()) return
        // On a touch screen the keyboard goes with it.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        onGo(written)
      }}
    >
      <Input
        ref={ref}
        type="text"
        inputMode="url"
        enterKeyHint="go"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Address"
        placeholder="Address, or a port such as 3000"
        data-quiet=""
        className="pr-8 [--control:28px] md:text-xs max-md:pr-10 max-md:[--control:36px]"
        value={written ?? shortOf(url)}
        onFocus={(e) => {
          setWritten(url)
          const field = e.currentTarget
          // Once all of the address is in it.
          requestAnimationFrame(() => field.select())
        }}
        onBlur={() => setWritten(undefined)}
        onChange={(e) => setWritten(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.blur()
        }}
      />
      {url !== "" && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground"
          aria-label={isLoading ? "Stop" : "Reload"}
          title={isLoading ? "Stop" : "Reload"}
          onClick={isLoading ? onStop : onReload}
        >
          {isLoading ? <XIcon /> : <RotateCwIcon />}
        </Button>
      )}
    </form>
  )
}
