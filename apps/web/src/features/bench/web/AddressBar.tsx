import { Badge, Button, Input } from "@veynode/ui"
import { RotateCwIcon, Volume2Icon, VolumeXIcon, XIcon } from "lucide-react"
import { type CSSProperties, type Ref, useState } from "react"

import { shortAddress } from "../links"
import type { Lendable } from "./lend"
import { StopDevices } from "./StopDevices"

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
  uses: readonly Lendable[]
  isLoading: boolean
  onGo: (written: string) => void
  onReload: () => void
  onStop: () => void
  onStopDevices: () => void
}) {
  const [written, setWritten] = useState<string>()
  const short = shortAddress(url)
  /** Whose page it is counts more than where on the site that is. */
  const [host = ""] = short.split(/(?=[/?#])/, 1)
  const isAtRest = written === undefined && url !== ""
  const hasSound = sound !== undefined && !yours
  const buttons = 1 + Number(hasSound) + Number(uses.length > 0)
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
        data-filled=""
        className={`${isAtRest ? "text-transparent" : ""} ${yours ? "[--badge:80px] max-md:[--badge:56px]" : "[--badge:0px]"} pr-[calc(8px+var(--badge)+24px*var(--buttons))] [--control:28px] max-md:pr-[calc(4px+var(--badge)+36px*var(--buttons))] md:text-xs max-md:[--control:36px]`}
        style={{ "--buttons": buttons } as CSSProperties}
        value={written ?? short}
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
      {isAtRest && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-[13px] text-base text-muted-foreground md:text-xs"
          // As the field leaves it free for the buttons.
          style={{ right: yours ? "calc(4px + 80px + 36px)" : `calc(4px + 36px * ${buttons})` }}
        >
          <span className="truncate">
            <span className="text-foreground">{host}</span>
            {short.slice(host.length)}
          </span>
        </div>
      )}
      <div className="absolute inset-y-0 right-1 flex items-center">
        <StopDevices uses={uses} size="icon-xs" onStop={onStopDevices} />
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
