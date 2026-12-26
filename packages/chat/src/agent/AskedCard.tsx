import type { AskAbout, AskCard } from "@veynode/protocol"
import { AppSticker, Button, Sticker, type StickerKind } from "@veynode/ui"
import { MessageResponse } from "@veynode/ui/markdown"
import { CheckIcon, XIcon } from "lucide-react"
import { use } from "react"

import { AppIconContext } from "../apps/AppCard"
import { AskHead } from "../parts/AskHead"
import { useKept } from "../parts/kept"
import { textOf } from "./steps"
import type { ToolItem } from "./timeline"
import { isAsking } from "./ToolStep"
import type { OnAnswer } from "./types"

const STICKERS: Record<AskAbout, StickerKind> = {
  terminal: "terminal",
  page: "globe",
  tabs: "tabs",
  task: "calendar",
  later: "hourglass",
  chat: "cards",
  agent: "robot",
  settings: "gear",
}

export type AskedItem = ToolItem & { card: AskCard }

/**
 * An agent wants to do something in Veynode itself: what, with which consequence, and on a click the rest. It is the card
 * of `TakeoverCard`, with a yes in place of what the person does by hand, and stays when it is answered.
 */
export function AskedCard({ item, onAnswer }: { item: AskedItem; onAnswer: OnAnswer }) {
  const { id, title, card, ask, status } = item
  const { about, line, command, open = false, ends = false } = card
  const [told, setTold] = useKept(`${id} asked`, open)
  const drawApp = use(AppIconContext)
  const asks = isAsking(item)
  const no = ask?.options.find(({ kind }) => kind.startsWith("reject"))
  const yes = ask?.options.find(({ kind }) => kind.startsWith("allow"))
  const answer = (optionId: string) => () => ask && onAnswer(ask.requestId, { kind: "option", optionId })
  const icon =
    typeof about === "string" ? (
      <Sticker kind={STICKERS[about]} size={40} />
    ) : about.logo === undefined ? (
      drawApp(about.app, 40)
    ) : (
      <AppSticker name={about.app} logo={about.logo} size={40} flat={false} />
    )
  return (
    <section data-slot="takeover" data-state={asks ? "waiting" : "ended"} aria-label={title}>
      <AskHead
        icon={icon}
        title={title}
        state={
          <>
            {asks ? <span data-state-dot="waiting" className="flex-none" /> : <EndSign item={item} />}
            {/* Unfolded, all of the line is there too. */}
            <span className={told ? undefined : "truncate"}>{asks ? line : `${endOf({ ask, status })} · ${line}`}</span>
          </>
        }
        open={told}
        onOpenChange={setTold}
      >
        <MessageResponse className="text-sm">{textOf(item)}</MessageResponse>
      </AskHead>
      {command !== undefined && (
        <div data-slot="takeover-command">
          <code aria-label="What it runs">{command}</code>
        </div>
      )}
      {asks && (
        <div data-slot="takeover-ways">
          {no && (
            <Button variant="ghost" className="text-muted-foreground" onClick={answer(no.optionId)}>
              {no.name}
            </Button>
          )}
          {yes && (
            <Button className="ml-auto" variant={ends ? "destructive" : "default"} onClick={answer(yes.optionId)}>
              {yes.name}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

function endOf({ ask, status }: Pick<ToolItem, "ask" | "status">): string {
  if (ask?.answer === "declined") return "Declined"
  if (ask?.answer !== "allowed") return "Not answered"
  return status === "failed" ? "Did not work" : "Allowed"
}

function EndSign({ item: { ask, status } }: { item: ToolItem }) {
  if (ask?.answer === "allowed" && status !== "failed") return <CheckIcon aria-hidden className="size-3.5 flex-none" />
  return <XIcon aria-hidden className="size-3.5 flex-none" />
}
