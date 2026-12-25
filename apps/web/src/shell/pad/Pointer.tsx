import type { CSSProperties, Ref } from "react"

/** `url` is its picture, whose `hotX` and `hotY` are where it points. Null: the computer hides it. */
export type Shape = { url: string; width: number; height: number; hotX: number; hotY: number } | null

/** The arrow of a Mac, for as long as the computer has not said another. */
export const ARROW: Shape = {
  url: `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="36" viewBox="0 0 12 18"><path d="M1 1v14l3.5-3.2 2.4 5.2 2.2-1-2.4-5H11z" fill="#000" stroke="#fff"/></svg>',
  )}`,
  width: 24,
  height: 36,
  hotX: 2,
  hotY: 2,
}
/** With all of a screen on a phone it would be too small to see: its longer side is not less than this, in px. */
const LEAST = 20

type PointerProps = {
  /** `use-view.ts` puts it where it points, and says in `--scale` how large the picture is drawn. */
  ref: Ref<HTMLDivElement>
  shape: Shape | undefined
  /** A finger holds the button of the mouse. */
  drags: boolean
}

/** Where fingers point on the picture, in the shape the computer gives it and as large as it would be there. */
export function Pointer({ ref, shape = ARROW, drags }: PointerProps) {
  return (
    <div ref={ref} aria-hidden className="pointer-events-none absolute top-0 left-0 hidden pointer-coarse:block">
      {drags && <span className="absolute -top-5 -left-5 size-10 rounded-full border-2 border-primary bg-primary/25" />}
      {shape && (
        <img
          src={shape.url}
          alt=""
          className="absolute top-0 left-0 max-w-none"
          style={
            {
              "--grow": `max(var(--scale, 1), ${LEAST / Math.max(shape.width, shape.height)})`,
              width: `calc(${shape.width}px * var(--grow))`,
              height: `calc(${shape.height}px * var(--grow))`,
              translate: `calc(${-shape.hotX}px * var(--grow)) calc(${-shape.hotY}px * var(--grow))`,
            } as CSSProperties
          }
        />
      )}
    </div>
  )
}
