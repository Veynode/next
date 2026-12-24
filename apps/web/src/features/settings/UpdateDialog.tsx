import { useMutation } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import type { Update } from "@veynode/protocol"
import { Button, DialogDescription, DialogHeader, DialogTitle, Progress, Spinner, Terminal } from "@veynode/ui"
import { PanelsTopLeftIcon } from "lucide-react"
import { useState } from "react"

import { loadAnew, usePageIsOld } from "../../data/new-page"
import { useNodes } from "../../data/node"
import { hasUpdate, type Place, placeKey } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { Row, Rows } from "./Rows"
import { whyByHand } from "./updates"

/** The computers with a newer version, and what each says of it. */
export const UpdateDialog: OverlayComponent = () => {
  const { places } = useNodes()
  const pageIsOld = usePageIsOld()
  // One that was updated here stays, and says so.
  const [seen, setSeen] = useState<string[]>([])
  const more = places.filter((place) => hasUpdate(place) && !seen.includes(placeKey(place)))
  if (more.length > 0) setSeen([...seen, ...more.map(placeKey)])
  const shown = places.filter((place) => seen.includes(placeKey(place)))
  const waits = shown.some(({ view }) => view.update?.next && !view.update.byHand && view.config.autoUpdate)
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">
          {shown.length > 0 || pageIsOld ? "Update Veynode" : "Veynode is up to date"}
        </DialogTitle>
        {waits && (
          <DialogDescription>
            Or leave it: it updates by itself once nobody has used it for ten minutes.
          </DialogDescription>
        )}
      </DialogHeader>
      {(shown.length > 0 || pageIsOld) && (
        <div className="flex flex-col gap-3">
          {shown.map((place) => (
            <ComputerUpdate key={placeKey(place)} place={place} />
          ))}
          {pageIsOld && (
            <Rows>
              <Row icon={<PanelsTopLeftIcon />} name="This page">
                <Button size="sm" variant="outline" onClick={loadAnew}>
                  Reload
                </Button>
              </Row>
            </Rows>
          )}
        </div>
      )}
    </>
  )
}

function ComputerUpdate({ place }: { place: Place }) {
  const { name, node, view } = place
  const { update } = view
  const updating = useMutation(nodeMutation("update/now", node))
  /** The chats it would break into, after it was pressed once. */
  const chats = updating.data ?? []
  // It is away for some seconds, and its last word was that it starts.
  const isStarting = update?.stage === "starting" || (view.status !== "online" && update?.next !== undefined)
  const isBusy = isStarting || update?.stage === "coming" || updating.isPending
  const asks = chats.length > 0 && !isBusy && update?.next !== undefined
  return (
    <section aria-label={name} className="flex flex-col gap-2">
      <Rows>
        <Row
          icon={<ComputerIcon place={place} size="row" />}
          name={name}
          detail={update?.next ? `${update.version} → ${update.next}` : update?.version}
          value={stateOf(update, isStarting)}
        />
      </Rows>
      {!isBusy && update?.failed && (
        <div className="flex flex-col gap-1 px-3 text-sm wrap-anywhere">
          <p>
            {update.failed.isBack
              ? `${update.next} did not start, so ${update.version} runs again.`
              : `${update.next} could not be installed.`}
          </p>
          <p className="line-clamp-4 whitespace-pre-wrap text-muted-foreground">{update.failed.why}</p>
        </div>
      )}
      {update?.next && update.byHand && (
        <div className="flex flex-col gap-2">
          <p className="px-3 text-sm text-muted-foreground">
            {whyByHand[update.byHand.why]} Run this there
            {update.byHand.why === "terminal" ? ", then end it with Ctrl+C and start it again:" : ":"}
          </p>
          <Terminal
            command={
              update.byHand.why === "terminal"
                ? update.byHand.command
                : `${update.byHand.command}${update.byHand.inPowerShell ? ";" : " &&"} vn restart`
            }
            output=""
          />
        </div>
      )}
      {update?.next && !update.byHand && !isBusy && !asks && (
        <Button variant="outline" size="lg" onClick={() => updating.mutate({ anyway: false })}>
          {update.failed ? "Try again" : "Update now"}
        </Button>
      )}
      {asks && (
        <div className="flex flex-col gap-2">
          <p className="px-3 text-sm">
            This stops {chats.length === 1 ? "a chat that is" : `${chats.length} chats that are`} at work:
          </p>
          <ul className="flex list-disc flex-col gap-1 pr-3 pl-8 text-sm">
            {chats.map(({ sessionId, title }) => (
              <li key={sessionId} className="wrap-anywhere">
                {title}
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button variant="outline" size="lg" onClick={() => updating.reset()}>
              Not now
            </Button>
            <Button variant="destructive" size="lg" onClick={() => updating.mutate({ anyway: true })}>
              Stop and update
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

function stateOf(update: Update | undefined, isStarting: boolean) {
  if (isStarting) return <Working>Restarting</Working>
  if (update?.stage === "coming")
    return <Progress aria-label="Downloading" value={Math.round((update.share ?? 0) * 100)} className="w-24" />
  return update && update.next === undefined && "Up to date"
}

const Working = ({ children }: { children: string }) => (
  <span className="flex items-center gap-2">
    <Spinner className="size-3.5" />
    {children}
  </span>
)
