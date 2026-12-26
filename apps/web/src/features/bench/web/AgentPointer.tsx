import type { WebPointer } from "@veynode/protocol"
import { MousePointer2Icon } from "lucide-react"
import { type CSSProperties, useEffect, useState } from "react"

import { AgentIcon, AgentMark } from "../../../shell/AgentIcon"
import type { LivePage } from "./page"

/** It fades so long after the last that was heard of it. */
const STAY_MS = 3_000
/** How large the disc with its mark is, and how far that is from where it points: under it, or over it at the foot of the page. */
const BADGE = 22
const AWAY = { mouse: { under: 15, over: 5 }, finger: { under: 23, over: 23 } }
/** Of the disc, from the page's edges. */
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

  const { by, isDown, ms, agent, color } = pointer
  const [x, y] = [pointer.x * scale, pointer.y * scale]
  const { under, over } = AWAY[by]
  const top = y + under + BADGE + EDGE <= height * scale ? y + under : y - over - BADGE
  const beside = by === "mouse" ? x + 13 : x - BADGE / 2
  const left = Math.max(EDGE, Math.min(beside, width * scale - EDGE - BADGE))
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
      <div data-slot="agent-pointer-badge" style={{ translate: `${left}px ${top}px`, width: BADGE, height: BADGE }}>
        {/* A computer that is not updated yet does not say which agent it is. */}
        {agent === undefined ? <AgentMark icon={undefined} size={14} /> : <AgentIcon agent={agent} size={14} />}
      </div>
    </div>
  )
}
