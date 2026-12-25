import type { Session } from "@veynode/protocol"
import { Button, Spinner } from "@veynode/ui"
import { useAtom } from "jotai"
import { MessageCircleIcon, MessageCircleQuestionMarkIcon, XIcon } from "lucide-react"
import { useEffect, useEffectEvent } from "react"

import { useOfSession } from "../../../data/node"
import { tell } from "../../../shell/tell"
import type { LivePage } from "./page"
import { type Sent, sentAtom, stageOf } from "./sent"
import { usePageView } from "./use-page"

/** The next turn may begin at once with what waited. */
const SETTLE_MS = 500

/**
 * How it goes with what was sent from this page, at its foot, so that the person can stay and see it change. Once the
 * agent is done the page is loaded anew, if it does not do that itself. `isAway`: something else stands there now.
 */
export function SentNote({
  session,
  tabId,
  page,
  isAway,
  onTalk,
}: {
  session: Session
  tabId: string
  page: LivePage
  isAway: boolean
  /** Shows the chat. Undefined: it is beside the page. */
  onTalk: (() => void) | undefined
}) {
  const [{ [tabId]: sent }, setAll] = useAtom(sentAtom)
  const queued = useOfSession(session.id, ({ state }) => state.queue.filter(({ stays }) => !stays).length)
  const isOpen = usePageView(page).status === "open"
  const now = stageOf(session, queued)
  const stage = sent?.isOver ? "over" : now
  const change = (more: Sent) => setAll((all) => (all[tabId] ? { ...all, [tabId]: { ...all[tabId], ...more } } : all))
  const end = useEffectEvent(() => change({ isOver: true }))
  const ends = sent !== undefined && !sent.isOver && now === "over"
  useEffect(() => {
    if (!ends) return
    const timer = setTimeout(end, SETTLE_MS)
    return () => clearTimeout(timer)
  }, [ends])

  const renew = useEffectEvent(() => {
    // The page may go meanwhile. Then the next one does it.
    page.renew().then(
      (came) => change({ came }),
      () => {},
    )
  })
  const isDue = sent?.isOver === true && sent.came === undefined && isOpen && !isAway
  useEffect(() => {
    if (isDue) renew()
  }, [page, isDue])

  if (!sent || isAway) return null
  const words =
    stage === "works" ? "Working on it" : stage === "asks" ? "Waiting for your answer" : session.said || "Done"
  const said = (
    <>
      {stage === "works" ? (
        <Spinner className="size-4 flex-none" />
      ) : stage === "asks" ? (
        <MessageCircleQuestionMarkIcon className="size-4 flex-none" />
      ) : (
        // Its last words, which may be why it failed.
        <MessageCircleIcon className="size-4 flex-none" />
      )}
      <span className="min-w-0 truncate">{words}</span>
    </>
  )
  const line = "flex h-8 min-w-0 items-center gap-2 px-2 text-sm"
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-2 pb-[calc(8px+var(--page-foot,0px))]">
      <div
        role="status"
        data-slot="panel"
        className="pointer-events-auto flex max-w-md min-w-0 items-center gap-1 bg-popover p-1 text-popover-foreground"
      >
        {onTalk ? (
          <button type="button" title="Show the chat" className={line} onClick={onTalk}>
            {said}
          </button>
        ) : (
          <div className={line} title={words}>
            {said}
          </div>
        )}
        {sent.came === "asks" && (
          <Button
            size="sm"
            variant="outline"
            title="What is written in the page will be lost"
            onClick={() => void page.renew(true).then((came) => change({ came }), tell)}
          >
            Reload
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss"
          title="Dismiss"
          onClick={() => setAll((all) => ({ ...all, [tabId]: undefined }))}
        >
          <XIcon />
        </Button>
      </div>
    </div>
  )
}
