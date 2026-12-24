import { Badge, Button, Input } from "@veynode/ui"
import { RotateCwIcon, Volume2Icon, VolumeXIcon, XIcon } from "lucide-react"
import { type Ref, useState } from "react"

/** Without what everybody knows: a browser shows an address so too. */
const shortOf = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/^([^/?#]+)\/$/, "$1")

export function AddressBar({
  ref,
  url,
  yours,
  sound,
  isLoading,
  onGo,
  onReload,
  onStop,
}: {
  ref: Ref<HTMLInputElement>
  url: string
  /** The person's own browser, when the page is in that: they are to see it all the time. */
  yours: string | undefined
  /** The page plays something, or is not to be heard. */
  sound: { isMuted: boolean; onMute: (muted: boolean) => void } | undefined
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
        className={`${yours ? "pr-28 max-md:pr-24" : sound ? "pr-14 max-md:pr-19" : "pr-8 max-md:pr-10"} [--control:28px] md:text-xs max-md:[--control:36px]`}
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
      {yours && (
        <Badge
          variant="secondary"
          className="pointer-events-none absolute top-1/2 right-8 max-w-20 -translate-y-1/2 truncate max-md:right-2"
        >
          Your {yours}
        </Badge>
      )}
      {sound && !yours && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className={`absolute top-1/2 right-7 -translate-y-1/2 max-md:right-9 ${sound.isMuted ? "text-muted-foreground" : ""}`}
          aria-label="Mute the page"
          aria-pressed={sound.isMuted}
          title={sound.isMuted ? "Unmute" : "Mute"}
          onClick={() => sound.onMute(!sound.isMuted)}
        >
          {sound.isMuted ? <VolumeXIcon /> : <Volume2Icon />}
        </Button>
      )}
      {url !== "" && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          // On a phone the address needs its place, and the menu has it.
          className={`absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground ${yours ? "max-md:hidden" : ""}`}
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
