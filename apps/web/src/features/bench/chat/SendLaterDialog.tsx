import { useQueryClient } from "@tanstack/react-query"
import { timeOf, useIsPast, whenOf } from "@veynode/chat"
import { promptOf, sendAll } from "@veynode/chat/log"
import type { OverlayComponent } from "@veynode/navigation/react"
import {
  Action,
  Actions,
  Button,
  DatePicker,
  DialogHeader,
  DialogTitle,
  Item,
  ItemActions,
  ItemContent,
  ItemTitle,
  TimePicker,
} from "@veynode/ui"
import { type ReactNode, useEffect, useState } from "react"

import { usePlace, useOfSession } from "../../../data/node"
import { keepSent } from "../../../data/pictures"
import { unsent, useUnsent } from "../../../data/unsent"
import { tell } from "../../../shell/tell"
import { useSessionOf } from "../../../shell/use-session-of"

/** When the node sends what is in the composer of a chat. */
export const SendLaterDialog: OverlayComponent = ({ overlay, close }) => {
  const { session, missing } = useSessionOf(overlay)
  const chat = overlay.param ?? ""
  const { node: there } = usePlace(chat)
  const queries = useQueryClient()
  const [{ text, attached }] = useUnsent(chat)
  const resetsAt = useOfSession(chat, ({ timeline }) => {
    const last = timeline.items.findLast(({ kind }) => kind === "notice" || kind === "prompt")
    return last?.kind === "notice" ? last.resetsAt : undefined
  })
  const [now, setNow] = useState(Date.now)
  const [chosen, setAt] = useState(() => nextHour(now))
  // The steps of the picker. The one that has begun is over.
  const soonest = (Math.floor(now / STEP) + 1) * STEP
  const at = Math.max(chosen, soonest)
  // It may stay open for hours, on a phone that was locked meanwhile.
  const isOld = useIsPast(soonest)
  useEffect(() => {
    if (isOld) setNow(Date.now())
  }, [isOld])
  // It is empty while the dialog leaves, too, and in a page that was loaded again it may come a moment later.
  const hasWords = text.trim() !== "" || attached.length > 0
  const [hadWords, setHadWords] = useState(hasWords)
  if (hasWords && !hadWords) setHadWords(true)

  const send = (when: number) => {
    const words = text.trim()
    const prompt = promptOf({ text: words, attached })
    keepSent(queries, chat, prompt)
    sendAll(
      (change) => unsent.change(chat, change),
      { text: words, attached },
      () => there.promptLater(chat, prompt, when),
    ).catch(tell)
    close()
  }

  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">
          {!session ? missing : hadWords ? "Send later" : "Nothing is written yet"}
        </DialogTitle>
      </DialogHeader>
      {session && hadWords && (
        <>
          <Actions>
            {timesFrom(now, resetsAt).map(([name, time]) => (
              <Action
                key={name}
                name={name}
                end={<span className="flex-none text-muted-foreground">{timeOf(time)}</span>}
                onClick={() => send(time)}
              />
            ))}
          </Actions>
          <div className="flex flex-col gap-4">
            <Actions>
              <Part name="Date">
                <DatePicker label="Date" value={at} min={soonest} onChange={setAt} />
              </Part>
              <Part name="Time">
                <TimePicker label="Time" value={at} min={soonest} onChange={setAt} />
              </Part>
            </Actions>
            <Button size="lg" onClick={() => send(at)}>
              Send {whenOf(at)}
            </Button>
          </div>
        </>
      )}
    </>
  )
}

function Part({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div role="listitem">
      <Item size="sm">
        <ItemContent>
          <ItemTitle>{name}</ItemTitle>
        </ItemContent>
        <ItemActions className="flex-none">{children}</ItemActions>
      </Item>
    </div>
  )
}

const STEP = 5 * 60_000
const HOUR = 60 * 60_000

const nextHour = (now: number) => new Date(now).setMinutes(120, 0, 0)

/** What people say most often, the next first, but before all of them the limit that is in the way. */
function timesFrom(now: number, resetsAt = 0): [name: string, at: number][] {
  const today = new Date(now)
  const at = (days: number, hour: number) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, hour).getTime()
  const isNight = today.getHours() < 6
  const usual: [name: string, at: number][] = [
    ["In an hour", now + HOUR],
    ...(today.getHours() < 19 ? [["This evening", at(0, 20)] as [string, number]] : []),
    [isNight ? "This morning" : "Tomorrow morning", at(isNight ? 0 : 1, 9)],
  ]
  return [
    // The limit is over a little later here than there.
    ...(resetsAt > now ? [["When the limit resets", resetsAt + 30_000] as [string, number]] : []),
    ...usual.toSorted(([, a], [, b]) => a - b),
  ]
}
