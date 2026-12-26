import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Marker,
  MarkerContent,
  type StickerKind,
  Switch,
  timeOf,
  atTimeOf,
} from "@veynode/ui"
import {
  ChevronDownIcon,
  CircleAlertIcon,
  CloudAlertIcon,
  FileTextIcon,
  GitBranchIcon,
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

import { Elapsed } from "../parts/Elapsed"
import { useKept } from "../parts/kept"
import { TalkCard, TalkCardFoot } from "../parts/TalkCard"
import { canRetry, type Trouble } from "./failures"
import type { NoticeItem } from "./timeline"
import { useIsPast } from "./use-is-past"

/** Asks for the same again. It is over when the agent is at it, or when the person was told why not. */
export type OnRetry = () => Promise<void>
export const RetryContext = createContext<OnRetry | null>(null)

/** Leads to where the person signs in to the agent. `itself`: to the one with this id, by its own program. `hasKey`: with a key. */
export type OnSignIn = (how: { itself?: string | undefined; hasKey?: boolean | undefined }) => void
export const SignInContext = createContext<OnSignIn | null>(null)

/** Goes to another chat, by its id. */
export const ChatContext = createContext<((id: string) => void) | null>(null)

/** Opens what chooses the model. */
export const ChangeModelContext = createContext<(() => void) | null>(null)

/**
 * Whether the session goes on by itself when its limit resets. `at`: when, or null. It is over as `OnRetry`. Keep it the
 * same as long as `at` is.
 */
export type GoOn = { at: number | null; onChange: (on: boolean) => Promise<void> }
export const GoOnContext = createContext<GoOn | null>(null)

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
  const { tone, title, detail, chat } = item
  const [open, setOpen] = useWords(item)
  const goTo = use(ChatContext)
  if (item.summary)
    return (
      <Marker variant="separator" data-status={item.summary} className="py-2 text-sm tabular-nums">
        <MarkerContent>{detail ? `${title} · ${detail}` : title}</MarkerContent>
        {item.startedAt !== undefined && (
          // With its room from the beginning, or the words would move as it comes.
          <span className="min-w-[3ch] flex-none">
            <Elapsed since={item.startedAt} />
          </span>
        )}
      </Marker>
    )
  if (chat)
    return (
      <div data-slot="branched">
        <GitBranchIcon aria-hidden />
        <span>Branched from</span>
        {goTo ? (
          <button type="button" onClick={() => goTo(chat.id)}>
            {chat.title}
          </button>
        ) : (
          <b>{chat.title}</b>
        )}
      </div>
    )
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
      <div data-slot="failed-line" data-fold-row="">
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
  const signIn = use(SignInContext)
  const signsIn = signIn !== null && (item.canSignIn === true || item.signsInTo !== undefined)
  const changeModel = use(ChangeModelContext)
  const changesModel = changeModel !== null && item.needsModel === true
  const isPast = useIsPast(item.resetsAt)
  const detail = isPast ? "You can go on now" : detailOf(item)
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <TalkCard sticker={thingOf(item)?.[0]} failed={tone === "error"} title={title} detail={detail}>
        {words && (
          <CollapsibleContent>
            <p data-slot="failure-words">{words}</p>
          </CollapsibleContent>
        )}
        {item.resetsAt !== undefined && <GoOnChoice resetsAt={item.resetsAt} isPast={isPast} />}
        {(words || signsIn || changesModel || retries) && (
          <TalkCardFoot>
            {words && (
              <CollapsibleTrigger render={<Button data-wide="" variant="ghost" size="lg" />}>
                Details
              </CollapsibleTrigger>
            )}
            {signsIn && (
              <Button
                data-wide=""
                data-way-on={changesModel ? undefined : ""}
                variant="ghost"
                size="lg"
                onClick={() => signIn({ itself: item.signsInTo, hasKey: item.hasKey })}
              >
                {item.hasKey ? "Change key" : "Sign in"}
              </Button>
            )}
            {changesModel && (
              <Button data-wide="" data-way-on="" variant="ghost" size="lg" onClick={changeModel}>
                Change model
              </Button>
            )}
            {retries && (
              <Button
                data-wide=""
                data-way-on={signsIn || changesModel ? undefined : ""}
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
          </TalkCardFoot>
        )}
      </TalkCard>
    </Collapsible>
  )
}

/** It is the person's to say: what there is after the reset is used up without them. */
function GoOnChoice({ resetsAt, isPast }: { resetsAt: number; isPast: boolean }) {
  const goOn = use(GoOnContext)
  const [asked, setAsked] = useState<boolean>()
  if (!goOn || (isPast && goOn.at === null)) return null
  const words = `Continue ${atTimeOf(goOn.at ?? resetsAt)}`
  return (
    <label data-slot="talk-card-choice">
      {words}
      <Switch
        aria-label={words}
        checked={asked ?? goOn.at !== null}
        onCheckedChange={(on) => {
          setAsked(on)
          void goOn.onChange(on).finally(() => setAsked(undefined))
        }}
      />
    </label>
  )
}
