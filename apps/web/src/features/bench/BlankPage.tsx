import type { Params } from "@veynode/protocol"
import { Button, Spinner, Sticker } from "@veynode/ui"
import type { ReactNode } from "react"

import { SessionAppIcon } from "../../shell/AppIcon"
import type { AppOffer, Offer } from "./kinds"

/** A page with nothing in it yet: the person says what it becomes. */
export function BlankPage({
  sessionId,
  offers,
  apps,
  opening,
  onChoose,
}: {
  sessionId: string
  offers: Offer[]
  apps: AppOffer[]
  /** What is on its way: an App's server may have to start first. */
  opening: Params<"bench/open"> | undefined
  onChoose: (what: Offer["what"] | Omit<AppOffer, "title">) => void
}) {
  const isOpening = ({ server, tool }: AppOffer) =>
    opening?.kind === "entry" && opening.server === server && opening.tool === tool
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-[var(--stack-inset-bottom,0px)]">
      <div role="group" aria-label="Open" className="m-auto flex w-full max-w-xs flex-col gap-1 py-6">
        {offers.map(({ what, title, detail, sticker }) => (
          <Row
            key={title}
            icon={<Sticker kind={sticker} size={32} />}
            title={title}
            detail={detail}
            onClick={() => onChoose(what)}
          />
        ))}
        {apps.length > 0 && <h2 className="px-3 pt-4 pb-1 text-sm text-muted-foreground">Apps</h2>}
        {apps.map((app) => (
          <Row
            key={`${app.server} ${app.tool}`}
            icon={<SessionAppIcon sessionId={sessionId} server={app.server} size={32} />}
            title={app.title}
            detail={app.server}
            busy={isOpening(app)}
            onClick={() => onChoose({ kind: app.kind, server: app.server, tool: app.tool })}
          />
        ))}
      </div>
    </div>
  )
}

function Row({
  icon,
  title,
  detail,
  busy = false,
  onClick,
}: {
  icon: ReactNode
  title: string
  detail: string
  busy?: boolean
  onClick: () => void
}) {
  return (
    <Button
      data-wide
      variant="ghost"
      className="h-auto w-full justify-start gap-3 px-3 py-2.5 text-left"
      aria-busy={busy}
      onClick={() => !busy && onClick()}
    >
      {icon}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{title}</span>
        <span className="truncate font-normal text-muted-foreground">{detail}</span>
      </span>
      {busy && (
        // Most are there before that.
        <span className="animate-in delay-300 fill-mode-both fade-in">
          <Spinner />
        </span>
      )}
    </Button>
  )
}
