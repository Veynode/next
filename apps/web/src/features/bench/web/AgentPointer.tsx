import type { WebPointer } from "@veynode/protocol"
import { MousePointer2Icon } from "lucide-react"
import { type CSSProperties, useEffect, useState } from "react"

import type { LivePage } from "./page"

/** It fades so long after the last that was heard of it. */
const STAY_MS = 3_000
/** How high its name is, and how far that is from where it points: under it, or over it at the foot of the page. */
const NAME = 20
const AWAY = { mouse: { under: 20, over: 6 }, finger: { under: 24, over: 24 } }
/** Of the name, from the page's edges. */
const EDGE = 4

/**
 * Where an agent's hand is on the page, and whose it is: an arrow, or where a finger touches. It is drawn over the page,
 * which knows nothing of it, and is as large on one that is shown smaller. Its look: hardware.css of @veynode/ui.
 */
export function AgentPointer({
  page,
  drawn: { width, height, scale },
}: {
  page: LivePage
  drawn: { width: number; height: number; scale: number }
}) {
  const [pointer, setPointer] = useState<WebPointer>()
  const [pressed, setPressed] = useState<{ x: number; y: number; at: number }>()
  const [isGone, setGone] = useState(false)
  useEffect(() => {
    let leaving: ReturnType<typeof setTimeout> | undefined
    let wasDown = false
    let isAway = true
    page.onPointer = (now) => {
      clearTimeout(leaving)
      leaving = setTimeout(() => {
        isAway = true
        setGone(true)
      }, now.ms + STAY_MS)
      setGone(false)
      // One that had gone comes in where it is now, and does not fly there from where it was.
      setPointer(isAway ? { ...now, ms: 0 } : now)
      isAway = false
      if (now.isDown && !wasDown && now.by === "mouse") setPressed({ x: now.x, y: now.y, at: performance.now() })
      wasDown = now.isDown
    }
    return () => {
      page.onPointer = undefined
      clearTimeout(leaving)
    }
  }, [page])
  if (!pointer) return null

  const { by, isDown, ms, name, color } = pointer
  const [x, y] = [pointer.x * scale, pointer.y * scale]
  const { under, over } = AWAY[by]
  const top = y + under + NAME + EDGE <= height * scale ? y + under : y - over - NAME
  const left = by === "mouse" ? `${x + 14}px` : `${x}px - 50%`
  return (
    <div
      // A finger does not come from where the mouse was.
      key={by}
      data-slot="agent-pointer"
      data-down={isDown || undefined}
      data-gone={isGone || undefined}
      aria-hidden
      style={{ "--agent": color, "--way": `${ms}ms` } as CSSProperties}
    >
      {pressed && (
        // It opens where it was pressed, and the arrow may be on its way again.
        <span
          key={pressed.at}
          data-slot="agent-pointer-ring"
          style={{ translate: `${pressed.x * scale}px ${pressed.y * scale}px` }}
          onAnimationEnd={() => setPressed(undefined)}
        />
      )}
      <div data-slot="agent-pointer-hand" style={{ translate: `${x}px ${y}px` }}>
        {by === "mouse" ? <MousePointer2Icon /> : <span data-slot="agent-pointer-touch" />}
      </div>
      <div
        data-slot="agent-pointer-name"
        // Percent are of its own width here, so nobody has to measure it.
        style={{ translate: `clamp(${EDGE}px, ${left}, ${width * scale - EDGE}px - 100%) ${top}px`, height: NAME }}
      >
        {name}
      </div>
    </div>
  )
}
