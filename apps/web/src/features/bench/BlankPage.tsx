import type { Params } from "@veynode/protocol"
import { Button, Spinner, Sticker } from "@veynode/ui"
import type { ReactNode } from "react"

import { SessionAppIcon } from "../../shell/AppIcon"
import { useAppNavigator } from "../../navigation"
import type { Offer } from "./kinds"
import type { AppOffer } from "./offered-apps"

const HEADING = "px-3 pb-1 text-sm text-muted-foreground"

/** A page with nothing in it yet: the person says what it becomes. In it are the `Offers` of a session, or of several. */
export const BlankPage = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-[var(--stack-inset-bottom,0px)]">
    <div className="m-auto flex w-full max-w-xs flex-col gap-4 py-6">{children}</div>
  </div>
)

export function Offers({
  sessionId,
  title,
  offers,
  apps,
  opening,
  onChoose,
}: {
  sessionId: string
  /** Whose they are, where there are several. */
  title?: string | undefined
  offers: Offer[]
  apps: AppOffer[]
  /** What is on its way: an App's server may have to start first. */
  opening: Params<"bench/open"> | undefined
  onChoose: (what: Offer["what"] | Omit<AppOffer, "title">) => void
}) {
  const isOpening = ({ server, tool }: AppOffer) =>
    opening?.kind === "entry" && opening.server === server && opening.tool === tool
  return (
    <div role="group" aria-label={title ?? "Open"} className="flex flex-col gap-1">
      {title !== undefined && <h2 className={HEADING}>{title}</h2>}
      {offers.map(({ what, title, detail, sticker }) => (
        <Row
          key={title}
          icon={<Sticker kind={sticker} size={32} />}
          title={title}
          detail={detail}
          onClick={() => onChoose(what)}
        />
      ))}
      {title === undefined && <h2 className={`${HEADING} pt-4`}>Apps</h2>}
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
      {title === undefined && <MoreApps />}
    </div>
  )
}

/** Where there are several computers it is below all of them, as the Store is for all. */
export function MoreApps() {
  const navigator = useAppNavigator()
  return (
    <Row
      icon={<Sticker kind="store" size={32} />}
      title="More Apps"
      detail="From the Store"
      onClick={() => navigator.openOverlay("store", { param: "apps" })}
    />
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
      className="h-auto w-full justify-start gap-3 px-3 py-2.5 text-left max-md:text-base"
      aria-busy={busy}
      onClick={() => !busy && onClick()}
    >
      {icon}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{title}</span>
        <span className="truncate font-normal text-muted-foreground max-md:text-sm">{detail}</span>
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
