import { SelectedText, Spinner } from "@veynode/ui"
import {
  type Readings,
  type Samples,
  VirtualList,
  type VirtualListAround,
  type VirtualListHandle,
  type VirtualListPosition,
} from "@veynode/virtual-list"
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { type Kept, KeptContext } from "../parts/kept"
import { useChatRoom } from "../room/context"
import { HeldRoom } from "./HeldRoom"
import { grow, lift, useGlide } from "./use-glide"
import { type GoTo, useGoTo } from "./use-go-to"
import { type Seen, seenIn, newsSince } from "./news"
import { ScrollToEnd } from "./ScrollToEnd"
import { useAppInHand } from "./use-app-in-hand"
import { useLine } from "./use-line"

/** What every row says of itself, whoever talks. */
export type ListRow = {
  id: string
  /** The space before it, in px. */
  above: number
  /** The sides on which its bubble meets another one of the same speaker: "above", "below" or both. */
  joins: string | undefined
  /** It is news to a reader who is further up: what is said or asked, not each step of the work. */
  news: boolean | number
  /** It is about to go. */
  goes?: boolean | undefined
}

/**
 * A message that has just come. What was sent is shown wherever the reader is, and rises out of the composer. What
 * was received grows out of its speaker's corner, if the reader is there to see it.
 */
export type Arrival = { id: string; how: "sent" | "received" }

/** Where the reader is, further up, and what there was when they left the end. */
type ReadingPosition = VirtualListPosition & { seen: Seen | undefined }

/** Where the reader is in a chat. It opens there again when it is given back. */
export type ReadingPlace = {
  /** Where it opens. Undefined: at its end. */
  defaultPosition?: ReadingPosition | undefined
  /** The reader has come to rest somewhere else, or leaves. Undefined: at the end. */
  onPositionChange?: ((position: ReadingPosition | undefined) => void) | undefined
  /** The reader leaves the end or is back there. This is said at once, also while they scroll. */
  onAtEndChange?: ((atEnd: boolean) => void) | undefined
  /** The end is less than a view away, or is not any more. Keep it the same function. */
  onNearEndChange?: ((near: boolean) => void) | undefined
}

/** The rows that are to stay for the reader, by their ids, as it is when it is called. */
export type Around = () => VirtualListAround | undefined

/** Where words that are selected in a chat can go, besides being copied. */
export type Quoting = {
  /** Along with what the person writes next. */
  onAdd: (text: string) => void
  /** To a side chat. Without it there is none. */
  onAside?: ((text: string) => void) | undefined
}

export type MessageListProps<T extends ListRow, S extends Samples> = ReadingPlace & {
  rows: T[]
  /** Draws one. */
  children: (row: T) => ReactNode
  samples: S
  /** How high a row is, with the space before it. Undefined for one that is drawn to know. */
  height: (row: T, width: number, by: Readings<S>) => number | undefined
  /** Keep it the same list while it says the same. Each one is shown once, whatever comes after it. */
  arrivals: readonly Arrival[]
  /** What came at the end does not glide in: it is the past. */
  still?: boolean | undefined
  /**
   * What was last goes, and something else comes in its place: the talk stays as high as it was until that has filled
   * the room. `by` is an id for each time it happens in a turn, and `turn` the row that began that.
   */
  holdsRoom?: { turn?: string | undefined; by?: string | undefined } | undefined
  /**
   * There is more before the first row. It is called early enough for a fling, and again when the reader `isClose` to
   * that.
   */
  onEarlier?: ((around: Around, isClose: boolean) => void) | undefined
  /** It is on its way then. */
  earlierComes?: boolean | undefined
  /** The last row is not the end. It is called when the reader comes close to it. */
  onLater?: ((around: Around) => void) | undefined
  /** And this before the button goes to the end. */
  onToEnd?: (() => Promise<void>) | undefined
  /**
   * The row that waits for the reader's answer. While its foot is out of sight, or it is none of these rows, the button
   * to the end says so.
   */
  asks?: string | undefined
  /** Under the last row. */
  after?: ReactNode
  quoting?: Quoting | undefined
  /** Brings a row into view, by its id, or a place in it. */
  goTo?: RefObject<GoTo | null> | undefined
}

/**
 * The scroll area of a chat, with Bots and with agents: only the rows near the view are in the page, the end stays in
 * view until the reader leaves it, and a button goes back there. Put it in a ChatRoom. What a row has to remember goes
 * through `useKept`.
 */
export function MessageList<T extends ListRow, S extends Samples>({
  rows,
  children,
  samples,
  height,
  arrivals,
  still = false,
  holdsRoom,
  onEarlier,
  earlierComes = true,
  onLater,
  onToEnd,
  asks,
  after,
  quoting,
  goTo,
  defaultPosition,
  onPositionChange,
  onAtEndChange,
  onNearEndChange,
}: MessageListProps<T, S>) {
  const room = useChatRoom()
  const area = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const start = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const list = useRef<VirtualListHandle>(null)
  const [atEnd, setAtEnd] = useState(defaultPosition === undefined)
  const [seen, setSeen] = useState(defaultPosition?.seen)
  // Nobody knows how many came as long as some of them are not here.
  const news = onLater ? 0 : newsSince(rows, seen)
  const [seesAsked, setSeesAsked] = useState(false)
  const isMissed = asks !== undefined && !seesAsked
  // What comes can push the end away from a reader who is a little above it: it is news then.
  const last = useRef<Seen>(undefined)
  useLayoutEffect(() => {
    last.current = seenIn(rows)
  }, [rows])
  const glide = useGlide(content)
  const line = useLine({ list, start, end, stopGlide: glide.stop })
  useAppInHand({ area, list, glide })
  const { keptOf, touched } = useKeptRows()
  const first = rows[0]?.id
  /** The first row there was when the ones before it were asked for. */
  const [earlierThan, setEarlierThan] = useState<string>()

  // What comes pushes the talk up. The place it opens at is just there.
  const onFollow = (px: number) => {
    if (!still && !line.isFolding()) glide.by(px, area.current?.clientHeight ?? 0)
  }

  const toEnd = () => {
    going.stop()
    // The browser's own smooth scroll takes as long as it likes. From far away only the last view of it is seen.
    const height = area.current?.clientHeight ?? 0
    const go = () => list.current?.scrollToEnd({ onJump: (px) => glide.by(Math.min(px, height), height) })
    if (onToEnd) void onToEnd().then(() => requestAnimationFrame(go))
    else go()
  }

  const going = useGoTo({ area, list })
  useImperativeHandle(goTo, () => (id, place) => {
    if (!place) {
      going.stop()
      list.current?.scrollTo(id, { align: "center", smooth: true })
      return () => {}
    }
    going.go(id, place)
    return going.leaveOff
  })

  const [shown] = useState(() => new Set<string>())
  useLayoutEffect(() => {
    const view = area.current
    const fresh = arrivals.filter(({ id }) => !shown.has(id))
    if (!view || fresh.length === 0) return
    for (const { id } of fresh) shown.add(id)
    if (fresh.some(({ how }) => how === "sent")) {
      // What was sent left the composer: it is lower already, and the room hears of it only after this.
      room?.fit()
      going.stop()
      list.current?.scrollToEnd({ onJump: (px) => glide.by(px, view.clientHeight) })
    }
    /** Returns those that are not drawn. */
    const show = (some: Arrival[], inFrame: boolean) => {
      const drawn = new Map([...view.querySelectorAll<HTMLElement>("[data-row]")].map((row) => [row.dataset.row, row]))
      return some.filter(({ id, how }) => {
        const row = drawn.get(id)
        if (row && how === "received") grow(row, inFrame)
        else if (row && room?.editor.current) lift(row, room.editor.current, inFrame)
        return !row
      })
    }
    // From far away its row is drawn when the scroll is known, which is before the next frame is painted.
    const later = show(fresh, false)
    if (later.length > 0) requestAnimationFrame(() => show(later, true))
  }, [arrivals, room, glide, going, shown])

  return (
    <div data-slot="transcript" className="relative flex min-h-0 w-full flex-1 flex-col overflow-hidden">
      <div
        ref={area}
        data-slot="transcript-viewport"
        data-stack-scroll="end"
        role="region"
        aria-label="Messages"
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the arrow keys scroll it
        tabIndex={0}
        // Not by a class: the list looks for it, also before the styles are there.
        style={{ overflowY: "auto" }}
        className="size-full min-h-0 min-w-0 scrollbar-thin scrollbar-gutter-stable overscroll-contain contain-content"
        {...line.handlers}
        onKeyDown={(event) => {
          // The browser would go to the last row that is here. With Shift it only selects up to there.
          const isEnd = event.key === "End" || (event.metaKey && event.key === "ArrowDown")
          if (
            !onToEnd ||
            !isEnd ||
            event.shiftKey ||
            (event.target as Element).matches("input, textarea, [contenteditable]")
          )
            return
          event.preventDefault()
          toEnd()
        }}
      >
        {/* It cuts what hangs out below while the content glides, or there would be more to scroll. Sideways as well,
            where nothing hangs out: with a clip of one axis iOS draws it 1px further left while it moves. */}
        <div className="min-h-full overflow-clip">
          {/* As wide as the composer: 48rem between the room's 16px. */}
          <div ref={content} data-slot="transcript-content" className="relative mx-auto w-full max-w-[50rem] px-4">
            <div
              ref={start}
              className="flex h-[calc(var(--title-inset,0px)+24px)] items-end justify-center pb-1 text-muted-foreground"
            >
              {onEarlier && earlierComes && earlierThan === first && <Spinner className="size-4" />}
            </div>
            <HeldRoom
              content={content}
              start={start}
              end={end}
              turn={holdsRoom?.turn}
              by={holdsRoom?.by}
              has={(id) => rows.some((row) => row.id === id)}
              still={still}
            />
            <VirtualList
              ref={list}
              items={rows.map((row) => ({ ...row, touched: touched.has(row.id) }))}
              anchor="end"
              samples={samples}
              height={(row, width, by) => (row.touched ? undefined : height(row, width, by))}
              onNearStart={(around, isClose) => {
                if (!onEarlier) return
                if (isClose) setEarlierThan(first)
                onEarlier(around, isClose)
              }}
              hasLater={onLater !== undefined}
              onNearEnd={onLater}
              onAtEndChange={(now) => {
                setAtEnd(now)
                onAtEndChange?.(now)
                // Not when it opens further up.
                if (!now && atEnd) setSeen(last.current)
              }}
              onFollow={onFollow}
              defaultPosition={defaultPosition}
              onPositionChange={(position) => onPositionChange?.(position && { ...position, seen })}
            >
              {(row) => (
                <KeptContext value={keptOf(row.id)}>
                  <div data-row={row.id} data-joins={row.joins} data-goes={row.goes} style={{ paddingTop: row.above }}>
                    {children(row)}
                    {row.id === asks && <Foot area={area} covered={end} onSight={setSeesAsked} />}
                  </div>
                </KeptContext>
              )}
            </VirtualList>
            {after}
            {onNearEndChange && <Foot area={area} onSight={onNearEndChange} />}
            <div ref={end} className="h-[calc(var(--composer-inset,0px)+12px)]" />
          </div>
        </div>
      </div>
      <ScrollToEnd
        shown={!atEnd || onLater !== undefined}
        news={news}
        asks={isMissed}
        onClick={({ currentTarget }) => {
          // It goes, and the arrow keys go on from here.
          if (document.activeElement === currentTarget) area.current?.focus({ preventScroll: true })
          toEnd()
        }}
      />
      <SelectedText
        box={area}
        read={isSaid}
        onAdd={
          quoting &&
          ((_, text) => {
            // First, as it may bring the composer back.
            quoting.onAdd(text)
            // What is said about it comes next. In the press itself, or a phone does not bring its keyboard.
            room?.editor.current?.focus()
          })
        }
        onAside={quoting?.onAside && ((_, text) => quoting.onAside?.(text))}
        inset={{ top: "var(--title-inset, 0px)", bottom: "var(--composer-inset, 0px)" }}
        seat={() => {
          const frame = room?.editor.current?.closest('[data-slot="composer-frame"]')
          return frame?.checkVisibility() ? frame : undefined
        }}
      />
    </div>
  )
}

/** Every word in a chat counts, whoever said it. */
const isSaid = () => true

type FootProps = {
  area: RefObject<HTMLElement | null>
  /** As high as what lies over the end of the talk. Without it what is less than a view further down is seen, too. */
  covered?: RefObject<HTMLElement | null>
  onSight: (sees: boolean) => void
}

/** The end of a row or of the talk, which tells whether the reader sees it. It takes no room. */
function Foot({ area, covered, onSight }: FootProps) {
  const foot = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!foot.current) return
    const tell = (looks: IntersectionObserverEntry[]) => {
      // A page under another one has no size, and nothing in it is in sight.
      if (area.current?.clientHeight) onSight(looks.at(-1)?.isIntersecting ?? false)
    }
    const watch = new IntersectionObserver(tell, {
      root: area.current,
      rootMargin: `0px 0px ${covered ? `${-(covered.current?.offsetHeight ?? 0)}px` : "100%"} 0px`,
    })
    watch.observe(foot.current)
    return () => {
      watch.disconnect()
      onSight(false)
    }
  }, [area, covered, onSight])
  return <span ref={foot} className="absolute" />
}

/** What the rows keep while they are out of the page, and which ones keep something. */
function useKeptRows() {
  const [all] = useState(() => new Map<string, Kept>())
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set())
  const keptOf = useCallback(
    (id: string) => {
      const kept = all.get(id) ?? {
        values: new Map(),
        onChange: () => setTouched((before) => (before.has(id) ? before : new Set(before).add(id))),
      }
      all.set(id, kept)
      return kept
    },
    [all],
  )
  return { keptOf, touched }
}
