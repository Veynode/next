import type { BenchTab } from "@veynode/protocol"
import { Button, duration, ease, motion } from "@veynode/ui"
import { CheckIcon, PlusIcon, XIcon } from "lucide-react"
import { type CSSProperties, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react"

import { BackButton } from "../../../shell/Page"
import { TabIcon, tintOf, titleOf } from "../look"
import { RATIO, useSight } from "./sights"
import "./tab-grid.css"

export type GridTab = { key: string; sessionId: string; tab: BenchTab }

/** How long a finger rests on a card to lift it; before that it scrolls the grid, or pushes the card out. */
const LIFT = 300
/** How far it may tremble meanwhile. */
const SLOP = 8
/** Pushed so far a card is closed. */
const OUT = 80

const isStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches

type Hold = { key: string; x: number; y: number; how?: "push" | "lift" | "drag"; timer: number }

/**
 * The tabs of a phone as cards, as Safari has them, with how each looked last. It covers the page: the tab in front
 * becomes its card as it opens, and the card that is chosen becomes the page.
 */
export function TabGrid({
  tabs,
  current,
  isTop,
  closing,
  onSelect,
  onClose,
  onMove,
  onMenu,
  onNew,
  onLeave,
  onGone,
}: {
  tabs: GridTab[]
  current: string | undefined
  /** Nothing is over it. */
  isTop: boolean
  closing: boolean
  onSelect: (key: string) => void
  onClose: (key: string) => void
  onMove: (key: string, to: number) => void
  onMenu: (key: string) => void
  onNew: () => void
  onLeave: () => void
  onGone: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const room = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const hold = useRef<Hold>(undefined)
  /** A finger has done something else with the card than press it. */
  const isUsed = useRef(false)
  const [lifted, setLifted] = useState<string>()
  /** The order while a card is dragged. It is told once, when it is let go. */
  const [order, setOrder] = useState<string[]>()
  const cardOf = (key: string | undefined) =>
    key === undefined ? null : list.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(key)}"]`)

  const isOpen = useRef(false)
  const latest = useRef({ current, onGone })
  useLayoutEffect(() => {
    latest.current = { current, onGone }
  })
  // From the page to the card, and back. Only transforms and opacity: the phone's graphics do all of it.
  useLayoutEffect(() => {
    const [ground, area] = [root.current, room.current]
    if (!ground || !area || (!closing && isOpen.current)) return
    isOpen.current = true
    const gone = () => {
      if (closing) latest.current.onGone()
    }
    const card = cardOf(latest.current.current)
    if (!closing) {
      card?.scrollIntoView({ block: "center" })
      ground.focus({ preventScroll: true })
    }
    if (isStill()) return gone()
    const how = {
      duration: duration.travel * 1000,
      easing: `cubic-bezier(${ease.morph.join()})`,
      fill: closing ? "forwards" : "none",
    } as const
    const direction = closing ? "normal" : "reverse"
    const moves = [ground.animate({ opacity: [1, 1, 0] }, { ...how, direction })]
    const frame = card?.querySelector<HTMLElement>("[data-frame]")
    if (card && frame) {
      const [from, to] = [frame.getBoundingClientRect(), area.getBoundingClientRect()]
      const scale = to.width / from.width
      const there = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${scale})`
      card.dataset.flies = ""
      const flight = frame.animate({ transform: ["none", there] }, { ...how, direction })
      if (!closing) flight.onfinish = () => delete card.dataset.flies
      moves.push(flight)
    }
    if (closing) moves[0]!.onfinish = gone
    return () => {
      for (const move of moves) move.cancel()
      if (card) delete card.dataset.flies
    }
  }, [closing])

  // Not passive: a card that is held must keep the grid from scrolling.
  useEffect(() => {
    const el = list.current
    const touch = (e: TouchEvent) => hold.current?.how && e.cancelable && e.preventDefault()
    el?.addEventListener("touchmove", touch, { passive: false })
    return () => {
      el?.removeEventListener("touchmove", touch)
      clearTimeout(hold.current?.timer)
    }
  }, [])

  const place = (key: string) => (order ? order.indexOf(key) : -1)
  // One that came meanwhile is at the end until the card is let go.
  const drawn = order
    ? [...tabs].sort((a, b) => (place(a.key) + 1 || tabs.length + 1) - (place(b.key) + 1 || tabs.length + 1))
    : tabs

  const letGo = () => {
    clearTimeout(hold.current?.timer)
    const card = cardOf(hold.current?.key)
    if (card) card.style.translate = card.style.opacity = ""
    hold.current = undefined
    setLifted(undefined)
    setOrder(undefined)
  }
  const down = (key: string) => (e: PointerEvent<HTMLElement>) => {
    isUsed.current = false
    if (e.button !== 0 || hold.current || (e.target as Element).closest("[data-close]")) return
    const timer = window.setTimeout(() => {
      if (!hold.current) return
      hold.current.how = "lift"
      isUsed.current = true
      setLifted(key)
    }, LIFT)
    hold.current = { key, x: e.clientX, y: e.clientY, timer }
  }
  const move = (e: PointerEvent<HTMLElement>) => {
    const held = hold.current
    if (!held) return
    const [x, y] = [e.clientX - held.x, e.clientY - held.y]
    if (!held.how) {
      if (Math.hypot(x, y) < SLOP) return
      clearTimeout(held.timer)
      // Upwards or down it scrolls, which the browser sees to.
      if (Math.abs(x) < Math.abs(y)) return void (hold.current = undefined)
      held.how = "push"
    }
    if (held.how === "lift" && Math.hypot(x, y) < SLOP) return
    isUsed.current = true
    const card = e.currentTarget
    if (!card.hasPointerCapture(e.pointerId)) card.setPointerCapture(e.pointerId)
    if (held.how === "push") {
      card.style.translate = `${x}px`
      card.style.opacity = String(Math.max(0.3, 1 - Math.abs(x) / 300))
      return
    }
    held.how = "drag"
    const own = card.parentElement!
    const cells = [...list.current!.children] as HTMLElement[]
    const from = cells.indexOf(own)
    const box = list.current!.getBoundingClientRect()
    // Where the cards are laid out, not where they are on their way there.
    const to = cells.findIndex((cell) => {
      const [left, top] = [e.clientX - box.left - cell.offsetLeft, e.clientY - box.top - cell.offsetTop]
      return left >= 0 && top >= 0 && left < cell.offsetWidth && top < cell.offsetHeight
    })
    if (to >= 0 && to !== from) {
      const next = drawn.map(({ key }) => key)
      next.splice(to, 0, ...next.splice(from, 1))
      // It stays under the finger, while its place becomes another.
      held.x += cells[to]!.offsetLeft - own.offsetLeft
      held.y += cells[to]!.offsetTop - own.offsetTop
      setOrder(next)
    }
    card.style.translate = `${e.clientX - held.x}px ${e.clientY - held.y}px`
  }
  const up = (e: PointerEvent<HTMLElement>) => {
    const held = hold.current
    if (!held) return
    const { key, how } = held
    const pushed = e.clientX - held.x
    const to = drawn.findIndex((tab) => tab.key === key)
    const isMoved = how === "drag" && to !== tabs.findIndex((tab) => tab.key === key)
    if (how === "push" && Math.abs(pushed) > OUT) return pushOut(key, Math.sign(pushed))
    letGo()
    if (isMoved) onMove(key, to)
    else if (how === "lift") onMenu(key)
  }
  const pushOut = (key: string, side: number) => {
    hold.current = undefined
    const card = cardOf(key)
    if (!card || isStill()) return onClose(key)
    const how = { duration: duration.popOut * 1000, easing: "ease-in", fill: "forwards" } as const
    const out = side === 0 ? { scale: 0.85, opacity: 0 } : { translate: `${side * innerWidth}px`, opacity: 0 }
    card.animate(out, how).onfinish = ({ target }) => {
      onClose(key)
      // Without a connection it stays.
      setTimeout(() => {
        ;(target as Animation).cancel()
        card.style.translate = card.style.opacity = ""
      }, 200)
    }
  }

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Tabs"
      tabIndex={-1}
      inert={!isTop || closing}
      data-slot="tab-grid"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return
        e.preventDefault()
        onLeave()
      }}
    >
      <header className="flex-none pt-[var(--stack-inset-top,0px)]">
        <div className="flex h-(--title-bar) items-center px-2">
          <BackButton onClick={onLeave} />
          <h2 className="min-w-0 flex-1 truncate px-2 font-medium">
            {tabs.length === 1 ? "1 tab" : `${tabs.length} tabs`}
          </h2>
          <Button variant="ghost" size="icon" aria-label="New tab" onClick={onNew}>
            <PlusIcon />
          </Button>
          <Button size="icon" aria-label="Done" onClick={onLeave}>
            <CheckIcon />
          </Button>
        </div>
      </header>
      <div ref={room} data-slot="tab-grid-room">
        <ul ref={list}>
          {drawn.map((one) => (
            <motion.li
              key={one.key}
              // What is held follows the finger, and not its place.
              layout={lifted === one.key ? false : "position"}
              layoutDependency={drawn.map(({ key }) => key).join()}
              data-lifted={lifted === one.key ? "" : undefined}
            >
              <div
                data-card={one.key}
                onPointerDown={down(one.key)}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={letGo}
                // Android has its own long press.
                onContextMenu={(e) => e.preventDefault()}
              >
                <Card
                  sessionId={one.sessionId}
                  tab={one.tab}
                  isCurrent={one.key === current}
                  onSelect={() => !isUsed.current && onSelect(one.key)}
                  onClose={() => pushOut(one.key, 0)}
                />
              </div>
            </motion.li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function Card({
  sessionId,
  tab,
  ...card
}: Omit<GridTab, "key"> & { isCurrent: boolean; onSelect: () => void; onClose: () => void }) {
  const title = titleOf(sessionId, tab)
  return (
    <>
      <button type="button" aria-label={title} aria-current={card.isCurrent} onClick={card.onSelect}>
        <Frame id={`${sessionId}:${tab.id}`} sessionId={sessionId} tab={tab} />
        <span>
          <TabIcon sessionId={sessionId} tab={tab} size={20} />
          <span className="truncate">{title}</span>
        </span>
      </button>
      <button type="button" data-close="" aria-label={`Close ${title}`} onClick={card.onClose}>
        <span>
          <XIcon />
        </span>
      </button>
    </>
  )
}

/** How the tab looked last. One that was not open here yet, and an App, whose picture no page can have, show their icon. */
function Frame({ id, sessionId, tab }: { id: string; sessionId: string; tab: BenchTab }) {
  const src = useSight(id)
  return (
    <span data-frame="" style={{ "--ratio": 1 / RATIO, "--tint": tintOf(tab) } as CSSProperties}>
      {src ? (
        <img src={src} alt="" draggable={false} decoding="async" />
      ) : tab.kind === "blank" ? (
        <PlusIcon className="size-7 text-muted-foreground" />
      ) : (
        <TabIcon sessionId={sessionId} tab={tab} size={72} />
      )}
    </span>
  )
}
