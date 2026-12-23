import {
  ContextMenu,
  ContextMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  motion,
  Reorder,
  transitions,
  useDragControls,
} from "@veynode/ui"
import { XIcon } from "lucide-react"
import {
  Fragment,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"

import { CLOSE, CLOSE_OTHERS, CLOSE_RIGHT, othersOf, REOPEN, rightOf } from "./tab-menu"

export type StripTab = { id: string; title: string; icon: ReactNode; count?: number | undefined }

/** How long a finger rests on a tab to lift it; before that it scrolls the strip. */
const LIFT = 300
/** How far it may tremble meanwhile. */
const SLOP = 4
/** So much of the next tab is seen beside the one in front. */
const EDGE = 20
/** A dropped tab goes to its place in about 150ms, without swinging. */
const DROP = { bounceStiffness: 900, bounceDamping: 60 }

/**
 * Tabs, as a browser's: press, drag, middle click, the x, a menu, the arrow keys. It says what the
 * person did and draws what it is given.
 */
export function TabStrip({
  label,
  tabs,
  active,
  canReopen,
  onSelect,
  onClose,
  onMove,
  onReopen,
  onMenu,
  places,
  onCarry,
  onLand,
  children,
}: {
  label: string
  tabs: StripTab[]
  active: string | undefined
  canReopen: boolean
  onSelect: (id: string) => void
  onClose: (ids: string[]) => void
  onMove: (id: string, to: number) => void
  onReopen: () => void
  /** Its menu is asked for, and shown elsewhere: on a phone. */
  onMenu?: ((id: string) => void) | undefined
  /** Where else a tab can go, for its menu. */
  places?: ((id: string) => { label: string; onChoose: () => void }[]) | undefined
  /** A tab is held outside the strip, here in the window. Without a place it is not any more. */
  onCarry?: ((id: string, at: { x: number; y: number } | undefined) => void) | undefined
  /** It is let go there. True if it found a place. */
  onLand?: (() => boolean) | undefined
  /** Stands right after the last tab: the + button. On a phone it stays at the end of the line. */
  children: ReactNode
}) {
  const line = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const refocus = useRef(false)
  const lifted = useRef(false)
  /** The tab that is held outside the strip. */
  const [out, setOut] = useState<string>()
  /** The order while a tab is dragged. It is told once, when the tab is dropped. */
  const [order, setOrder] = useState<string[] | null>(null)
  /** After a click on an x the widths stay, so the next x comes under the pointer. */
  const [held, setHeld] = useState<Record<string, number> | null>(null)

  const elements = () => [...(strip.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])]

  /** The whole of the tab in front is to be seen. Only the strip scrolls: the page may be on its way in. */
  const show = () => {
    const tab = strip.current?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!strip.current || !list.current || !tab) return
    const el = strip.current
    const start = list.current.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft
    // With the first or the last one, also what stands before or after it.
    const left = tab.previousElementSibling ? start + tab.offsetLeft - EDGE : 0
    const right = tab.nextElementSibling ? start + tab.offsetLeft + tab.offsetWidth + EDGE : el.scrollWidth
    if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth
    if (left < el.scrollLeft) el.scrollLeft = left
  }
  useEffect(() => {
    show()
    if (refocus.current)
      strip.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true })
    refocus.current = false
  }, [active, tabs.length])
  // A tab gets another title, or the strip another width.
  const showAgain = useEffectEvent(() => !lifted.current && show())
  useEffect(() => {
    const observer = new ResizeObserver(() => showAgain())
    if (strip.current) observer.observe(strip.current)
    if (list.current) observer.observe(list.current)
    return () => observer.disconnect()
  }, [])

  // Not passive: a lifted tab must keep the strip from scrolling, and a wheel turns it sideways.
  useEffect(() => {
    const el = strip.current
    if (!el) return
    const touch = (e: TouchEvent) => lifted.current && e.preventDefault()
    const wheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
    el.addEventListener("touchmove", touch, { passive: false })
    el.addEventListener("wheel", wheel, { passive: false })
    return () => {
      el.removeEventListener("touchmove", touch)
      el.removeEventListener("wheel", wheel)
    }
  }, [])

  const place = (id: string) => (order ? order.indexOf(id) : -1)
  // One that came meanwhile is at the end until the drop.
  const drawn = order
    ? [...tabs].sort((a, b) => (place(a.id) + 1 || tabs.length + 1) - (place(b.id) + 1 || tabs.length + 1))
    : tabs
  const drop = (id: string, keep: boolean) => {
    const to = drawn.findIndex((tab) => tab.id === id)
    const landed = out === id && keep && onLand?.() === true
    if (out !== undefined && !landed) onCarry?.(id, undefined)
    setOut(undefined)
    setOrder(null)
    // Let go outside, it is another's now, or is back where it was.
    if (out === id) return
    if (keep && to >= 0 && to !== tabs.findIndex((tab) => tab.id === id)) onMove(id, to)
  }

  /** Where it is now, also when the strip scrolls under a pointer that rests: Motion only looks while that moves. */
  const drag = (id: string, at: { x: number; y: number }) => {
    const { left: start = 0, right = 0, top = 0, bottom = 0 } = line.current?.getBoundingClientRect() ?? {}
    const isOut = onCarry !== undefined && (at.y < top || at.y > bottom || at.x < start || at.x > right)
    if (isOut || out !== undefined) onCarry?.(id, isOut ? at : undefined)
    setOut(isOut ? id : undefined)
    if (isOut) return
    const all = elements()
    const from = drawn.findIndex((tab) => tab.id === id)
    const own = all[from]?.getBoundingClientRect()
    if (!own || !list.current) return
    const { left } = list.current.getBoundingClientRect()
    // Where they are laid out, not where they are on their way there.
    const middles = all.map((tab) => left + tab.offsetLeft + tab.offsetWidth / 2)
    let to = middles.findIndex((middle, i) => i < from && own.left < middle)
    if (to < 0) to = middles.findLastIndex((middle, i) => i > from && own.right > middle)
    if (to < 0) return
    const next = drawn.map((tab) => tab.id)
    next.splice(to, 0, ...next.splice(from, 1))
    setOrder(next)
  }

  const closeWithX = (id: string) => {
    const at = tabs.findIndex((tab) => tab.id === id)
    const widths = elements().map((tab) => tab.getBoundingClientRect().width)
    const next = tabs[at + 1]
    setHeld({
      ...Object.fromEntries(tabs.map((tab, i) => [tab.id, widths[i]!])),
      ...(next && { [next.id]: widths[at]! }),
    })
    onClose([id])
  }

  const key = (e: KeyboardEvent, id: string) => {
    const at = tabs.findIndex((tab) => tab.id === id)
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (step && (e.ctrlKey || e.metaKey) && e.shiftKey) {
      onMove(id, Math.max(0, Math.min(tabs.length - 1, at + step)))
    } else if (step) {
      refocus.current = true
      onSelect(tabs[(at + step + tabs.length) % tabs.length]!.id)
    } else if (e.key === "Home" || e.key === "End") {
      refocus.current = true
      onSelect(tabs.at(e.key === "Home" ? 0 : -1)!.id)
    } else if (e.key === "Delete" || e.key === "Backspace") {
      refocus.current = true
      onClose([id])
    } else if (e.key === "Enter" || e.key === " ") {
      onSelect(id)
    } else return
    e.preventDefault()
  }

  // Tabs glide when the strip itself changes, not when the page around it does.
  const layout = JSON.stringify([drawn.map(({ id, title, count }) => [id, title, count]), held])

  return (
    <div
      ref={line}
      className="flex h-full min-w-0 flex-1 items-center gap-1 max-md:gap-0"
      onPointerLeave={() => setHeld(null)}
    >
      <motion.div
        ref={strip}
        layoutScroll
        // It cuts off what leaves it: so it is as high as its line and 3px wider than the tabs, for the shadow of one
        // that is lifted. On a phone it fills the line, and fades out before the way back and before the + button.
        className="-mx-[3px] flex h-full min-w-0 items-center overflow-x-auto overscroll-x-contain px-[3px] [scrollbar-width:none] max-md:mx-0 max-md:flex-1 max-md:px-2 max-md:mask-x-from-[calc(100%-8px)]"
      >
        <Reorder.Group
          ref={list}
          as="div"
          axis="x"
          role="tablist"
          aria-label={label}
          className="relative flex w-max flex-none items-center gap-1 p-px"
          values={drawn.map(({ id }) => id)}
          // Said in `drag`.
          onReorder={() => {}}
        >
          {drawn.map((tab) => (
            <Tab
              key={tab.id}
              tab={tab}
              selected={tab.id === active}
              width={held?.[tab.id]}
              layout={layout}
              // The next x is under the pointer at once.
              still={held !== null && !order}
              list={list}
              out={out === tab.id}
              onLift={(up) => (lifted.current = up)}
              onDrag={(at) => drag(tab.id, at)}
              onDrop={(keep) => drop(tab.id, keep)}
              onSelect={() => onSelect(tab.id)}
              onClose={() => onClose([tab.id])}
              onCloseWithX={() => closeWithX(tab.id)}
              onKeyDown={(e) => key(e, tab.id)}
              onMenu={onMenu && (() => onMenu(tab.id))}
            >
              <DropdownMenuItem onClick={() => onClose([tab.id])}>{CLOSE}</DropdownMenuItem>
              <DropdownMenuItem disabled={tabs.length === 1} onClick={() => onClose(othersOf(tabs, tab.id))}>
                {CLOSE_OTHERS}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={rightOf(tabs, tab.id).length === 0}
                onClick={() => onClose(rightOf(tabs, tab.id))}
              >
                {CLOSE_RIGHT}
              </DropdownMenuItem>
              {places?.(tab.id).map((place, i) => (
                <Fragment key={place.label}>
                  {i === 0 && <DropdownMenuSeparator />}
                  <DropdownMenuItem onClick={place.onChoose}>{place.label}</DropdownMenuItem>
                </Fragment>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!canReopen} onClick={onReopen}>
                {REOPEN}
              </DropdownMenuItem>
            </Tab>
          ))}
        </Reorder.Group>
      </motion.div>
      {children}
    </div>
  )
}

type TabProps = {
  tab: StripTab
  selected: boolean
  width: number | undefined
  /** Another one: the strip was laid out again. */
  layout: string
  still: boolean
  list: RefObject<HTMLDivElement | null>
  out: boolean
  onLift: (up: boolean) => void
  onDrag: (at: { x: number; y: number }) => void
  /** Not to be kept: Escape, or its menu came. */
  onDrop: (keep: boolean) => void
  onSelect: () => void
  onClose: () => void
  onCloseWithX: () => void
  onKeyDown: (e: KeyboardEvent) => void
  onMenu: (() => void) | undefined
  /** Its menu, where `onMenu` does not show it. */
  children: ReactNode
}

/** One tab. Motion drags it and moves the others; when a press is a drag is said here. */
function Tab(props: TabProps) {
  const {
    tab,
    selected,
    width,
    layout,
    still,
    list,
    out,
    onLift,
    onDrag,
    onDrop,
    onSelect,
    onClose,
    onCloseWithX,
    onKeyDown,
    onMenu,
  } = props
  const controls = useDragControls()
  const press = useRef<{ x: number; timer: number } | null>(null)
  const kept = useRef(true)
  const held = useRef(false)
  const [up, setUp] = useState(false)

  const lift = (is: boolean) => {
    setUp(is)
    onLift(is)
  }
  const letGo = () => {
    clearTimeout(press.current?.timer)
    press.current = null
    lift(false)
  }
  const cancel = () => {
    kept.current = false
    controls.stop()
    controls.cancel()
    letGo()
  }
  const giveUp = useEffectEvent(cancel)
  useEffect(() => {
    if (!up) return
    // Before what has the focus: a terminal would take it for its own.
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      giveUp()
    }
    window.addEventListener("keydown", escape, { capture: true })
    return () => window.removeEventListener("keydown", escape, { capture: true })
  }, [up])
  useEffect(() => () => clearTimeout(press.current?.timer), [])

  const down = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest("[data-close]")) return
    kept.current = true
    if (e.pointerType !== "touch") {
      // Also outside the window. An App it is dragged over leaves it the pointer (app.css). A finger is its tab's anyway.
      e.currentTarget.setPointerCapture(e.pointerId)
      controls.start(e)
      return onSelect()
    }
    const start = e.nativeEvent
    const timer = window.setTimeout(() => {
      lift(true)
      controls.start(start)
    }, LIFT)
    press.current = { x: e.clientX, timer }
  }

  return (
    <ContextMenu
      onOpenChange={(opens, details) => {
        if (!opens) return
        cancel()
        if (!onMenu) return
        held.current = true
        details.cancel()
        onMenu()
      }}
    >
      <ContextMenuTrigger
        render={
          <Reorder.Item
            as="div"
            value={tab.id}
            layout="position"
            layoutDependency={layout}
            transition={still ? { duration: 0 } : transitions.settle}
            dragListener={false}
            dragControls={controls}
            // Between the first tab and the last.
            dragConstraints={list}
            dragElastic={0}
            dragMomentum={false}
            dragTransition={DROP}
            onDragStart={() => lift(true)}
            onDrag={(_, { point }) => onDrag(point)}
            onDragEnd={() => {
              letGo()
              onDrop(kept.current)
            }}
          />
        }
        role="tab"
        data-slot="tab"
        data-tab={tab.id}
        aria-selected={selected}
        aria-label={tab.title}
        title={tab.title}
        tabIndex={selected ? 0 : -1}
        className={[
          "group/tab relative flex max-w-[178px] min-w-0 flex-none items-center pr-1.5 pl-2 text-sm max-md:text-base",
          "cursor-default outline-none select-none [-webkit-touch-callout:none]",
          selected || up ? "bg-muted" : "text-muted-foreground hover:bg-muted/60",
          up ? "shadow-sm" : "",
          out ? "opacity-0" : "",
        ].join(" ")}
        style={{ flex: width ? `0 0 ${width}px` : undefined }}
        onPointerDown={down}
        onTouchStart={() => {
          held.current = false
        }}
        // The finger that opened the menu does not select as well.
        onTouchEnd={(e) => held.current && e.preventDefault()}
        // A finger that moves before the tab is lifted scrolls the strip.
        onPointerMove={(e) => press.current && !up && Math.abs(e.clientX - press.current.x) > SLOP && letGo()}
        onPointerUp={letGo}
        onPointerCancel={cancel}
        // A finger selects when it lifts: until then it may be scrolling.
        onClick={(e) => !(e.target as Element).closest("[data-close]") && onSelect()}
        // Or a middle press would start the browser's own scrolling.
        onMouseDown={(e) => e.button === 1 && e.preventDefault()}
        onAuxClick={(e) => e.button === 1 && onClose()}
        onKeyDown={onKeyDown}
      >
        {tab.icon}
        {/* Tabs do not shrink, the strip scrolls. Only a long title, such as a web page's, fades out. */}
        <span className="min-w-0 flex-1 overflow-hidden mask-r-from-[calc(100%-8px)] pr-2 pl-1.5 whitespace-nowrap">
          {tab.title}
        </span>
        {tab.count ? <span className="pr-1 text-xs text-muted-foreground tabular-nums">{tab.count}</span> : null}
        {/* Delete does the same from the keyboard. */}
        <span
          data-close=""
          aria-hidden
          className={`grid size-[18px] flex-none place-items-center rounded-full hover:bg-foreground/10 ${selected ? "" : "opacity-0 group-hover/tab:opacity-100 pointer-coarse:invisible"}`}
          onClick={onCloseWithX}
        >
          <XIcon className="size-3" />
        </span>
      </ContextMenuTrigger>
      <DropdownMenuContent className="w-56">{props.children}</DropdownMenuContent>
    </ContextMenu>
  )
}
