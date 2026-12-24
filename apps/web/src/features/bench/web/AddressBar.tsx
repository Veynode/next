import type { WebDevice } from "@veynode/protocol"
import { Badge, Button, Input } from "@veynode/ui"
import { MicIcon, RotateCwIcon, VideoIcon, Volume2Icon, VolumeXIcon, XIcon } from "lucide-react"
import { type CSSProperties, type Ref, useState } from "react"

/** Without what everybody knows: a browser shows an address so too. */
const shortOf = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/^([^/?#]+)\/$/, "$1")

export function AddressBar({
  ref,
  url,
  yours,
  sound,
  uses,
  isLoading,
  onGo,
  onReload,
  onStop,
  onStopDevices,
}: {
  ref: Ref<HTMLInputElement>
  url: string
  /** The person's own browser, when the page is in that: they are to see it all the time. */
  yours: string | undefined
  /** The page plays something, or is not to be heard. */
  sound: { isMuted: boolean; onMute: (muted: boolean) => void } | undefined
  /** What the page hears and sees the person with. */
  uses: readonly WebDevice[]
  isLoading: boolean
  onGo: (written: string) => void
  onReload: () => void
  onStop: () => void
  onStopDevices: () => void
}) {
  const [written, setWritten] = useState<string>()
  const hasSound = sound !== undefined && !yours
  const buttons = 1 + Number(hasSound) + Number(uses.length > 0)
  const stopsDevices = `Stop the ${uses.join(" and the ")}`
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
        className={`${yours ? "[--badge:80px] max-md:[--badge:56px]" : "[--badge:0px]"} pr-[calc(8px+var(--badge)+24px*var(--buttons))] [--control:28px] max-md:pr-[calc(4px+var(--badge)+36px*var(--buttons))] md:text-xs max-md:[--control:36px]`}
        style={{ "--buttons": buttons } as CSSProperties}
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
      <div className="absolute inset-y-0 right-1 flex items-center">
        {uses.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="text-destructive"
            aria-label={stopsDevices}
            title={stopsDevices}
            onClick={onStopDevices}
          >
            {uses.includes("camera") ? <VideoIcon /> : <MicIcon />}
          </Button>
        )}
        {yours && (
          <Badge variant="secondary" className="pointer-events-none mr-1 max-w-20 truncate">
            Your {yours}
          </Badge>
        )}
        {hasSound && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className={sound.isMuted ? "text-muted-foreground" : ""}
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
            className={`text-muted-foreground ${yours ? "max-md:hidden" : ""}`}
            aria-label={isLoading ? "Stop" : "Reload"}
            title={isLoading ? "Stop" : "Reload"}
            onClick={isLoading ? onStop : onReload}
          >
            {isLoading ? <XIcon /> : <RotateCwIcon />}
          </Button>
        )}
      </div>
    </form>
  )
}
