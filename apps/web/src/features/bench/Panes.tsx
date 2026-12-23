import { type CSSProperties, type ReactNode, useRef } from "react"

import { Divider } from "../../shell/Divider"
import { LEAST_HEIGHT, LEAST_WIDTH } from "../../shell/Sheet"
import { countOf, isSplit, type Layout, type Pane, type Path, type Split } from "./split"

const STEP = 0.02

/** The panes of a bench where they stand, with the lines between them. */
export function Panes({
  layout,
  path = [],
  onResize,
  children,
}: {
  layout: Layout
  path?: Path
  onResize: (path: Path, share: number) => void
  children: (pane: Pane) => ReactNode
}) {
  return isSplit(layout) ? (
    <TwoParts split={layout} path={path} onResize={onResize}>
      {children}
    </TwoParts>
  ) : (
    children(layout)
  )
}

function TwoParts({
  split,
  path,
  onResize,
  children,
}: {
  split: Split
  path: Path
  onResize: (path: Path, share: number) => void
  children: (pane: Pane) => ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const { across, share, parts } = split
  /** What a part keeps, with the lines inside it. */
  const leastOf = (part: Layout) => countOf(part, across) * ((across ? LEAST_WIDTH : LEAST_HEIGHT) + 1) - 1
  const [first, second] = [leastOf(parts[0]), leastOf(parts[1])]
  const fit = (value: number) => {
    const size = (across ? box.current?.clientWidth : box.current?.clientHeight) || first + second
    return Math.max(first / size, Math.min(1 - second / size, value))
  }
  const change = (value: number) => onResize(path, value)
  return (
    <div
      ref={box}
      className={`flex min-h-0 min-w-0 flex-1 ${across ? "flex-row" : "flex-col"}`}
      style={{ "--first": `${share * 100}%` } as CSSProperties}
    >
      <div
        className="flex min-h-0 min-w-0"
        style={{ flex: `0 0 clamp(${first}px, var(--first), calc(100% - ${second + 1}px))` }}
      >
        <Panes layout={parts[0]} path={[...path, 0]} onResize={onResize}>
          {children}
        </Panes>
      </div>
      <Divider
        label="Resize panes"
        upright={across}
        share={share}
        shareAt={({ clientX, clientY }) => {
          if (!box.current) return undefined
          const { left, top, width, height } = box.current.getBoundingClientRect()
          return fit(across ? (clientX - left) / width : (clientY - top) / height)
        }}
        onDraw={(value) => box.current?.style.setProperty("--first", `${value * 100}%`)}
        onShare={change}
        onStep={(by) => change(fit(share + by * STEP))}
        onReset={() => change(0.5)}
      />
      <div className="flex min-h-0 min-w-0 flex-1">
        <Panes layout={parts[1]} path={[...path, 1]} onResize={onResize}>
          {children}
        </Panes>
      </div>
    </div>
  )
}
