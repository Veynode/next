import { useQuery } from "@tanstack/react-query"
import { uncovered } from "@veynode/chat"
import { useMode } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"
import { wordsIn } from "@veynode/protocol/search"
import { DRAWN_AHEAD } from "@veynode/virtual-list"
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react"

import { useOfSession, usePlace } from "../../../data/node"
import { FindBar } from "../../../shell/FindBar"
import { markWords, placesOrLinks } from "../../../shell/marks"
import { findQuery } from "../queries"
import { beginAt, lastSaid, outOfView, stepFrom } from "./find-steps"
import { backToComposer, type Finding, leaveAt } from "./finding"
import { goToEntry, rowOfEntry, stayIn } from "./go-to-entry"

/** Until the person has stopped typing. */
const TYPING_MS = 150
const ROWS = `[data-row]:not(${DRAWN_AHEAD})`
const TALK = '[data-slot="transcript-viewport"]'
/** With the button that goes to its end. */
const AROUND_TALK = '[data-slot="transcript"]'
/** What the reader does in the talk by themselves. */
const ACTS = ["wheel", "touchmove", "pointerdown", "keydown"] as const

const isDrawn = (range: Range) => range.getBoundingClientRect().height > 0

/**
 * The bar under a talk, and the marks in it. It counts the messages that the node has found, as most of them are not in
 * the page, and marks the words in those that are.
 */
export function FindInTalk({
  session,
  finding,
  box,
}: {
  session: Session
  finding: Finding
  box: RefObject<HTMLElement | null>
}) {
  const { id: sessionId } = session
  const { node: there } = usePlace(sessionId)
  const phone = useMode() === "stack"
  const [from] = useState(() => finding.left ?? finding)
  const [text, setText] = useState(from.text)
  const [asked, setAsked] = useState(from.text.trim())
  useEffect(() => {
    const timer = setTimeout(() => setAsked(text.trim()), TYPING_MS)
    return () => clearTimeout(timer)
  }, [text])
  // What is said while the reader is further up may not be here: the list of chats tells of it, too.
  const said = `${session.status} ${session.said} ${useOfSession(sessionId, ({ timeline }) => lastSaid(timeline))}`
  /** They are still those of the search over all chats, which looks at titles, too. */
  const orMost = finding.seq !== undefined && asked === finding.text.trim()
  const { data } = useQuery(findQuery(sessionId, asked, said, orMost))
  const found = asked ? data?.found : undefined
  const isNone = data?.text === asked && data.found.length === 0
  /** The entry of the message that is shown. */
  const [now, setNow] = useState(from.seq)
  useEffect(() => leaveAt(finding, { text, seq: now }), [finding, text, now])
  const at = found?.findIndex(({ seq }) => seq === now) ?? -1

  const marking = useRef<ReturnType<typeof markWords>>(undefined)
  /** What is to be done once there is a talk. */
  const waiting = useRef<() => void>(undefined)
  const rowNow = () => {
    const id = now === undefined ? undefined : rowOfEntry(sessionId, now)
    return id === undefined
      ? undefined
      : (box.current?.querySelector(`${ROWS}[data-row="${CSS.escape(id)}"]`) ?? undefined)
  }
  const isNow = useEffectEvent((row: Element) => row === rowNow())
  const drawn = useEffectEvent(() => {
    const then = waiting.current
    waiting.current = undefined
    then?.()
  })
  useEffect(() => {
    if (!box.current) return
    // Some of the words alone are not what was looked for.
    const marks = markWords(box.current, ROWS, isNone ? [] : wordsIn(asked), (row) => isNow(row), drawn, true)
    marking.current = marks
    return () => marks.stop()
  }, [box, asked, isNone])
  useEffect(() => marking.current?.renew(), [now])

  /** The entry up to which the reader has come. It stays while they type on, though that takes them elsewhere. */
  const reader = useRef<number>(undefined)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const act = ({ target }: Event) => {
      if (!(target instanceof Element && target.closest(AROUND_TALK))) return
      reader.current = undefined
      there.stay(sessionId)
    }
    for (const name of ACTS) el.addEventListener(name, act, { passive: true, capture: true })
    return () => {
      for (const name of ACTS) el.removeEventListener(name, act, { capture: true })
    }
  }, [box, there, sessionId])
  const readerAt = () => {
    const talk = box.current?.querySelector(TALK)
    if (!talk) return Infinity
    const { bottom } = uncovered(talk)
    const below = [...talk.querySelectorAll<HTMLElement>(ROWS)].find((row) => row.getBoundingClientRect().top >= bottom)
    const { items, later = Infinity } = there.session(sessionId).timeline
    return (items.find(({ id }) => id === below?.dataset.row)?.seq ?? later) - 1
  }

  // What the person wants last counts: other words and closing the bar end a step that is still on its way.
  useEffect(
    () => () => {
      waiting.current = undefined
      stayIn(sessionId)
    },
    [sessionId, asked],
  )

  /** `index`: to that one of its words. Without it to the first, unless the reader is to stay where some are seen. */
  const goTo = (seq: number, index?: number, stays = false) => {
    if (!box.current?.querySelector(ROWS)) {
      waiting.current = () => goTo(seq, index, stays)
      return
    }
    const words = wordsIn(asked)
    void goToEntry(sessionId, seq, (row) => {
      const places = placesOrLinks(row, words).filter(isDrawn)
      if (index !== undefined) return places[index]
      const talk = stays ? row.closest(TALK) : null
      const view = talk && uncovered(talk)
      const seen = view && places.find((place) => isIn(place.getBoundingClientRect(), view))
      return seen ?? places[0]
    })
  }

  /** What was looked for last. */
  const known = useRef<string>(undefined)
  const begin = useEffectEvent(() => {
    // It goes to the message it was opened for without waiting for the others.
    if (from.seq !== undefined && known.current === undefined) goTo(from.seq, undefined, true)
  })
  useEffect(() => begin(), [])
  const answered = useEffectEvent(() => {
    if (!data || data.text !== asked) return
    const isNew = known.current !== asked
    const isFirst = known.current === undefined
    known.current = asked
    const next = found?.find(({ seq }) => seq === now)
    if (next && (!isNew || isFirst)) return
    if (isFirst && from.seq !== undefined) reader.current = from.seq
    reader.current ??= readerAt()
    const { seq } = data.found[beginAt(data.found, isNew ? reader.current : (now ?? reader.current))] ?? {}
    setNow(seq)
    if (isNew && seq !== undefined) goTo(seq, undefined, true)
  })
  useEffect(() => answered(), [data, asked])
  useEffect(() => {
    if (asked) return
    known.current = ""
    setNow(undefined)
  }, [asked])

  const step = (by: 1 | -1) => {
    if (!found?.length || data?.text !== text.trim()) return setAsked(text.trim())
    const row = rowNow()
    const talk = row?.closest(TALK)
    if (row && talk && now !== undefined) {
      const view = uncovered(talk)
      if (isIn(row.getBoundingClientRect(), view)) {
        const places = placesOrLinks(row, wordsIn(asked)).filter(isDrawn)
        const next = outOfView(
          places.map((place) => place.getBoundingClientRect()),
          view,
          by,
        )
        if (next !== undefined) return goTo(now, next)
      }
    }
    const { seq } = found[stepFrom(found.length, at < 0 ? 0 : at, by)]!
    reader.current = seq
    setNow(seq)
    goTo(seq)
  }

  const close = () => {
    backToComposer(sessionId)
    if (phone) return
    box.current?.querySelector<HTMLElement>('[data-slot="composer-editor"]')?.focus({ preventScroll: true })
  }
  return (
    // The composer keeps its state and what is written in it. The frame is what the talk fades out behind.
    <div
      data-slot="composer-frame"
      data-instead=""
      data-field=""
      className="relative mx-auto w-full max-w-3xl [&~*]:hidden!"
    >
      <FindBar
        look="composer"
        label="Find in chat"
        text={text}
        onText={setText}
        found={found && { count: found.length, at: Math.max(at, 0) + 1, more: data?.more }}
        onStep={step}
        onClose={close}
        asked={finding.asked}
      />
    </div>
  )
}

/** Whether some of it is in view. */
const isIn = (at: { top: number; bottom: number }, view: { top: number; bottom: number }) =>
  at.bottom > view.top && at.top < view.bottom
