import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Marker,
  MarkerContent,
  type StickerKind,
  ToastSticker,
} from "@veynode/ui"
import {
  ChevronDownIcon,
  CircleAlertIcon,
  CloudAlertIcon,
  FileTextIcon,
  HourglassIcon,
  KeyRoundIcon,
  LaptopIcon,
  type LucideIcon,
  MessageSquarePlusIcon,
  OctagonMinusIcon,
  SquareTerminalIcon,
  UnplugIcon,
} from "lucide-react"
import { createContext, use, useState } from "react"

import { useKept } from "../parts/kept"
import { canRetry, type Trouble } from "./failures"
import { timeOf } from "./rows"
import type { NoticeItem } from "./timeline"
import { useIsPast } from "./use-is-past"

/** Asks for the same again. It is over when the agent is at it, or when the person was told why not. */
export type OnRetry = () => Promise<void>
export const RetryContext = createContext<OnRetry | null>(null)

/** The thing each is about, on the card and before the line. One without has the sign that something went wrong. */
const THINGS: Partial<Record<Trouble, [StickerKind, LucideIcon]>> = {
  limit: ["hourglass", HourglassIcon],
  busy: ["hourglass", HourglassIcon],
  service: ["cloud", CloudAlertIcon],
  connection: ["plug", UnplugIcon],
  sign_in: ["key", KeyRoundIcon],
  full: ["newChat", MessageSquarePlusIcon],
  length: ["doc", FileTextIcon],
  refusal: ["stop", OctagonMinusIcon],
  stopped: ["terminal", SquareTerminalIcon],
  restarted: ["laptop", LaptopIcon],
}
const thingOf = ({ about }: NoticeItem) => (about ? THINGS[about] : undefined)

/** The quiet line under what a notice says. */
export const detailOf = ({ detail, resetsAt }: NoticeItem) =>
  resetsAt === undefined ? detail : `Resets ${timeOf(resetsAt)}`

/** What the agent said of it itself is behind a press: it is for whoever wants to know more. */
const useWords = ({ id }: NoticeItem) => useKept(`${id} words`, false)

/** What is said beside the talk: one quiet text. So is a failure after which the talk went on. */
export function NoticeLine({ item }: { item: NoticeItem }) {
  const { tone, title, detail } = item
  const [open, setOpen] = useWords(item)
  if (tone === "info")
    return (
      <Marker className="text-sm">
        <MarkerContent>
          {title}
          {detail && <span className="block opacity-80">{detail}</span>}
        </MarkerContent>
      </Marker>
    )
  const words = item.words ?? detail
  const Mark = thingOf(item)?.[1] ?? CircleAlertIcon
  return (
    <Collapsible data-slot="failed" open={open} onOpenChange={setOpen}>
      <div data-slot="failed-line">
        <Mark aria-hidden />
        {words ? (
          // The Tab key goes past what only folds.
          <CollapsibleTrigger tabIndex={-1} data-slot="failed-title">
            <span>{title}</span>
            <ChevronDownIcon data-chevron aria-hidden />
          </CollapsibleTrigger>
        ) : (
          <p data-slot="failed-title">
            <span>{title}</span>
          </p>
        )}
      </div>
      {words && (
        <CollapsibleContent>
          <p data-slot="failure-words">{words}</p>
        </CollapsibleContent>
      )}
    </Collapsible>
  )
}

/** The work is not done, and this is why: what happened in one sentence, what helps, and at its foot the way on. */
export function FailureCard({ item }: { item: NoticeItem }) {
  const { tone, title, words } = item
  const [open, setOpen] = useWords(item)
  const [asking, setAsking] = useState(false)
  const retry = use(RetryContext)
  const retries = retry !== null && canRetry(item)
  const detail = useIsPast(item.resetsAt) ? "You can go on now" : detailOf(item)
  return (
    <Collapsible data-slot="failure" open={open} onOpenChange={setOpen}>
      <div data-slot="failure-head">
        <ToastSticker sticker={thingOf(item)?.[0]} failed={tone === "error"} />
        <div>
          <p data-slot="failure-title">{title}</p>
          {detail && <p data-slot="failure-detail">{detail}</p>}
        </div>
      </div>
      {words && (
        <CollapsibleContent>
          <p data-slot="failure-words">{words}</p>
        </CollapsibleContent>
      )}
      {(words || retries) && (
        <div data-slot="failure-foot">
          {words && (
            <CollapsibleTrigger render={<Button data-wide="" variant="ghost" size="lg" />}>Details</CollapsibleTrigger>
          )}
          {retries && (
            <Button
              data-wide=""
              data-way-on=""
              variant="ghost"
              size="lg"
              disabled={asking}
              onClick={() => {
                setAsking(true)
                void retry().finally(() => setAsking(false))
              }}
            >
              Try again
            </Button>
          )}
        </div>
      )}
    </Collapsible>
  )
}
