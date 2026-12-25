import { useAtom } from "jotai"
import { type CSSProperties, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react"

import { Divider } from "./Divider"
import { orElse, savedAtom } from "./use-saved"

/** The bench's share of the sheet. */
const SHARE = 0.5
const shareAtom = savedAtom("bench-share", orElse<number>(SHARE))
const STEP = 0.02
/** The least each side keeps, in px. Both together are the `@min-[720px]` below. */
const LEAST = 360
/** The least of a bench with so many panes side by side, and the lines between them. It says so with `data-columns`. */
const leastOf = (columns: number) => columns * (LEAST + 1) - 1
/** The least height of a pane, its tabs included. */
export const LEAST_HEIGHT = 160
export const LEAST_WIDTH = LEAST

type Room = { columns: number; rows: number }

/**
 * How many panes of a bench there is room for in the sheet around this, side by side and one above the other. Undefined
 * until it was measured, which is before anything is seen: panes drawn by a guess would glide from there to their place.
 */
export function useRoom(inside: RefObject<HTMLElement | null>): Room | undefined {
  const [room, setRoom] = useState<Room>()
  useLayoutEffect(() => {
    const sheet = inside.current?.closest<HTMLElement>("[data-sheet]")
    if (!sheet) return setRoom({ columns: 1, rows: 1 })
    const read = () => {
      const columns = Math.max(1, Math.floor((sheet.clientWidth - LEAST) / (LEAST + 1)))
      const rows = Math.max(1, Math.floor((sheet.clientHeight + 1) / (LEAST_HEIGHT + 1)))
      setRoom((now) => (now?.columns === columns && now.rows === rows ? now : { columns, rows }))
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(sheet)
    return () => observer.disconnect()
  }, [inside])
  return room
}

/**
 * The bench as it is drawn. Opened or closed beside a page that stays, it slides, and one that was closed is
 * drawn until it is out. Another page, and the first one, have their bench or have none: nothing moves.
 */
function useSlide(page: string | undefined, bench: ReactNode) {
  const panel = useRef<HTMLDivElement>(null)
  const last = useRef<ReactNode>(undefined)
  const open = Boolean(bench)
  const [slide, setSlide] = useState({ page, open, moves: false })
  if (slide.page !== page || slide.open !== open) setSlide({ page, open, moves: slide.page === page })
  useLayoutEffect(() => {
    if (bench) last.current = bench
  }, [bench])
  useLayoutEffect(() => {
    if (!slide.moves) return
    let current = true
    const settle = () => current && setSlide((now) => ({ ...now, moves: false }))
    // None where it does not slide: without room for both, or with less motion.
    const running = panel.current?.getAnimations() ?? []
    if (running.length === 0) settle()
    else void Promise.allSettled(running.map(({ finished }) => finished)).then(settle)
    return () => {
      current = false
    }
  }, [slide])
  return { panel, open, moves: slide.moves, drawn: open ? bench : slide.moves ? last.current : undefined }
}

/**
 * The sheet of a wide screen: the page, and beside it the bench when one is open. The line between
 * them is dragged. Without room for both the bench stands in for the page, which stays as it is under it.
 * `page` says which page `main` is.
 */
export function Sheet({ page, main, bench }: { page: string | undefined; main: ReactNode; bench: ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null)
  const [share, setShare] = useAtom(shareAtom)
  const { panel, open, moves, drawn } = useSlide(page, bench)
  const fit = (value: number) => {
    const width = sheet.current?.offsetWidth ?? LEAST * 2
    const columns = panel.current?.querySelector<HTMLElement>("[data-columns]")?.dataset.columns
    const least = leastOf(Number(columns ?? 1))
    return Math.max(least / width, Math.min(1 - LEAST / width, value))
  }
  const width = { "--bench": `${share * 100}cqw` } as CSSProperties
  /** On the two that are as wide as that: nothing hands it down (app.css). */
  const draw = (value: number) => {
    for (const part of [panel.current, panel.current?.firstElementChild as HTMLElement | null | undefined])
      part?.style.setProperty("--bench", `${value * 100}cqw`)
  }
  return (
    <div
      ref={sheet}
      data-sheet=""
      // Clipped, not hidden: what takes the focus while it is still outside must not scroll the sheet.
      className="@container relative flex h-full min-h-0 w-full overflow-clip"
    >
      <div className={`relative min-w-0 flex-1 ${drawn ? "hidden @min-[720px]:flex" : "flex"}`}>{main}</div>
      {drawn && (
        <>
          <Divider
            label="Resize bench"
            upright
            share={share}
            className="hidden @min-[720px]:block"
            shareAt={({ clientX }) => {
              if (!sheet.current) return undefined
              const { right, width } = sheet.current.getBoundingClientRect()
              return fit((right - clientX) / width)
            }}
            onDraw={draw}
            onShare={setShare}
            onStep={(by) => setShare(fit(share - by * STEP))}
            onReset={() => setShare(SHARE)}
          />
          {/* Kept to the room there is: the share may have been set in a wider window. */}
          <div
            ref={panel}
            style={width}
            className={`relative min-w-0 flex-1 [--least:360px] has-[[data-columns='2']]:[--least:721px] has-[[data-columns='3']]:[--least:1082px] has-[[data-columns='4']]:[--least:1443px] @min-[720px]:flex-none ${open ? "@min-[720px]:w-[clamp(var(--least),var(--bench),calc(100cqw-360px))]" : "@min-[720px]:w-0"} ${moves ? "duration-(--dur-glide) ease-(--ease-out) motion-reduce:transition-none @min-[720px]:transition-[width] @min-[720px]:starting:w-0" : ""}`}
          >
            {/* As wide as it will be from the start, so that nothing in it is laid out again on the way. */}
            <div style={width} className="h-full @min-[720px]:w-[clamp(var(--least),var(--bench),calc(100cqw-360px))]">
              {drawn}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
