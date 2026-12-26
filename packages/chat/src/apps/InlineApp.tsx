import { Button } from "@veynode/ui"
import { ArrowUpRightIcon, XIcon } from "lucide-react"
import { type ReactNode, use, useEffect, useRef, useState } from "react"

import { AppCard, AppIconContext, useOrigin } from "./AppCard"
import { AppSlot } from "./AppSlot"
import type { ChatApp } from "./bridge"
import type { AppHost } from "./host"
import { TRIAL } from "./inline"

export type InlineAppProps = {
  app: ChatApp
  host: AppHost
  /** Undefined: it has not said it yet. Until then it is its card, and starts out of sight. */
  height: number | undefined
  /** Why its server cannot be asked now, in a few words. */
  problem?: string | undefined
  /** Brings it beside the chat. */
  onOpen: () => void
  /** Ends it, and leaves its card. */
  onClose: () => void
}

/** An App that runs in the conversation itself, under a line of ours that says which one it is, and from whom. */
export function InlineApp({ app, host, height, problem, onOpen, onClose }: InlineAppProps) {
  const shown = height !== undefined
  return (
    <div data-slot="app-inline" data-shown={shown || undefined}>
      {shown ? (
        <Bar app={app} problem={problem} onOpen={onOpen} onClose={onClose} />
      ) : (
        <AppCard app={app} onOpen={onOpen} />
      )}
      <Room title={app.title} height={height ?? TRIAL} shown={shown}>
        <AppSlot host={host} onExpand={onOpen} />
      </Room>
    </div>
  )
}

/** All of it but the App: how high that is, is known before the App is there. */
export const InlineAppFrame = ({ app }: { app: ChatApp }) => (
  <div data-slot="app-inline" data-shown>
    <Bar app={app} />
  </div>
)

type BarProps = { app: ChatApp; problem?: string | undefined; onOpen?: () => void; onClose?: () => void }

const Bar = ({ app, problem, onOpen, onClose }: BarProps) => {
  const { title, server } = app
  const from = useOrigin(app)
  return (
    <div data-slot="app-bar">
      {use(AppIconContext)(server, 20)}
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{title}</span>
        {from !== undefined && <span className="text-muted-foreground"> · {from}</span>}
        {problem !== undefined && <span className="text-(--waiting)"> · {problem}</span>}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground"
        aria-label={`Open ${title} beside the chat`}
        onClick={onOpen}
      >
        <ArrowUpRightIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground"
        aria-label={`Close ${title}`}
        onClick={onClose}
      >
        <XIcon />
      </Button>
    </div>
  )
}

/**
 * A finger that scrolls the conversation goes over the App, which would keep it. So on a touch screen the App has the
 * touches only once it was tapped, and until something else is.
 */
function Room({
  title,
  height,
  shown,
  children,
}: {
  title: string
  height: number
  shown: boolean
  children: ReactNode
}) {
  const room = useRef<HTMLDivElement>(null)
  const [used, setUsed] = useState(false)
  useEffect(() => {
    if (!used) return
    const elsewhere = (e: PointerEvent) => !room.current?.contains(e.target as Node) && setUsed(false)
    document.addEventListener("pointerdown", elsewhere, { capture: true })
    return () => document.removeEventListener("pointerdown", elsewhere, { capture: true })
  }, [used])
  return (
    <div ref={room} data-slot="app-room" inert={!shown} style={{ height }}>
      {children}
      {shown && !used && (
        <button
          type="button"
          data-slot="app-use"
          aria-label={`Use ${title}`}
          className="absolute inset-0 hidden items-end justify-center pb-3 pointer-coarse:flex"
          onClick={() => {
            setUsed(true)
            // Its focus says that the person uses it. Many an App keeps a touch from giving it that by itself.
            room.current?.querySelector("iframe")?.focus({ preventScroll: true })
          }}
        >
          <span className="rounded-full bg-foreground/75 px-3 py-1 text-xs text-background">Tap to use</span>
        </button>
      )}
    </div>
  )
}
