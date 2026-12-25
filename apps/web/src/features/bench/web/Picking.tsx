import { useQueryClient } from "@tanstack/react-query"
import { attach, attachPictured, promptOf } from "@veynode/chat/log"
import { type PageElement, withoutSecrets } from "@veynode/protocol"
import { Button, enterSends, Textarea, Toggle, useMediaQuery } from "@veynode/ui"
import { ArrowUpIcon, ImageIcon, MaximizeIcon, MinimizeIcon, PlusIcon, XIcon } from "lucide-react"
import { useEffect, useEffectEvent, useRef, useState } from "react"

import { usePlace } from "../../../data/node"
import { keepSent } from "../../../data/pictures"
import { unsent } from "../../../data/unsent"
import { tell } from "../../../shell/tell"
import {
  beginPicking,
  aroundOf,
  describeElement,
  endPicking,
  measure,
  type Picked,
  pickAt,
  pickBeside,
  pictureOfPage,
  showElement,
} from "./pick"
import type { LivePage } from "./page"

const CARD = { width: 336, height: 188 }
const GAP = 8
/** The page may scroll or draw itself anew under the frame of what was chosen. */
const FOLLOW_MS = 250

/**
 * Over the page: the person points at an element, chooses it and says what they want of it. That goes to the agent at
 * once, with what the page says about the element, or to the composer, where several wait to be sent together.
 */
export function Picking({
  page,
  sessionId,
  drawn: { width, height, scale },
  onAdded,
  onSent,
  onEnd,
}: {
  page: LivePage
  sessionId: string
  drawn: { width: number; height: number; scale: number }
  onAdded: () => void
  onSent: () => void
  onEnd: () => void
}) {
  const [hovered, setHovered] = useState<Picked>()
  const [chosen, setChosen] = useState<Picked>()
  const at = useRef<{ x: number; y: number }>(undefined)
  const asking = useRef(false)
  const shown = chosen ?? hovered

  useEffect(() => {
    beginPicking(page)
    return () => endPicking(page)
  }, [page])

  /** One question at a time, and the last place is always asked for. */
  const look = async () => {
    if (asking.current || !at.current) return
    const { x, y } = at.current
    at.current = undefined
    asking.current = true
    const picked = await pickAt(page, x, y).catch(() => undefined)
    asking.current = false
    setHovered(picked)
    void look()
  }
  const placeOf = (e: React.PointerEvent | React.WheelEvent | React.MouseEvent) => {
    const box = e.currentTarget.getBoundingClientRect()
    return { x: (e.clientX - box.left) / scale, y: (e.clientY - box.top) / scale }
  }
  const step = async (where: "around" | "inside") => {
    const next = shown && (await pickBeside(page, shown.objectId, where).catch(() => undefined))
    if (!next) return
    if (chosen) setChosen(next)
    else setHovered(next)
  }

  const key = useEffectEvent((e: KeyboardEvent) => {
    // They are an input method's, or for what stands over the page.
    if (e.isComposing || e.keyCode === 229) return
    if (e.target instanceof Element && e.target.closest("[role=menu], [role=listbox], [role=dialog]")) return
    if (e.key === "Escape") {
      if (chosen) setChosen(undefined)
      else onEnd()
    } else if (chosen || (e.target instanceof Element && e.target.closest("input, textarea, [contenteditable]"))) return
    else if (e.key === "ArrowUp") void step("around")
    else if (e.key === "ArrowDown") void step("inside")
    else if (e.key === "Enter" && hovered) setChosen(hovered)
    else return
    e.preventDefault()
    e.stopPropagation()
  })
  useEffect(() => {
    window.addEventListener("keydown", key, true)
    return () => window.removeEventListener("keydown", key, true)
  }, [])

  const chosenId = chosen?.objectId
  useEffect(() => {
    if (chosenId === undefined) return
    const timer = setInterval(() => {
      measure(page, chosenId).then(
        (now) => now && setChosen((was) => (was?.objectId === chosenId ? now : was)),
        () => {},
      )
    }, FOLLOW_MS)
    return () => clearInterval(timer)
  }, [page, chosenId])
  // The keyboard took of the room, and the element may be under it.
  const seenIn = useRef(height)
  useEffect(() => {
    if (height === seenIn.current) return
    const timer = setTimeout(() => {
      seenIn.current = height
      if (chosenId !== undefined) showElement(page, chosenId)
    }, FOLLOW_MS)
    return () => clearTimeout(timer)
  }, [page, chosenId, height])

  return (
    <div className="absolute inset-0 overflow-clip">
      <div
        className={`absolute inset-0 ${chosen ? "" : "cursor-crosshair"}`}
        onPointerMove={(e) => {
          if (chosen || e.pointerType === "touch") return
          at.current = placeOf(e)
          void look()
        }}
        onPointerLeave={() => setHovered(undefined)}
        onClick={(e) => {
          if (chosen) return setChosen(undefined)
          const { x, y } = placeOf(e)
          pickAt(page, x, y).then(setChosen, () => {})
        }}
        onWheel={(e) => {
          const roll = { type: "mouseWheel", ...placeOf(e), deltaX: e.deltaX, deltaY: e.deltaY }
          page.tell("Input.dispatchMouseEvent", roll)
          if (chosen) return
          at.current = placeOf(e)
          void look()
        }}
      />
      {shown && <Outline picked={shown} scale={scale} room={{ width: width * scale, height: height * scale }} />}
      {chosen && (
        <CommentCard
          key={chosen.objectId}
          page={page}
          sessionId={sessionId}
          picked={chosen}
          scale={scale}
          room={{ width: width * scale, height: height * scale }}
          onStep={(where) => void step(where)}
          onAdded={() => {
            setChosen(undefined)
            setHovered(undefined)
            onAdded()
          }}
          onSent={onSent}
          onCancel={() => setChosen(undefined)}
        />
      )}
    </div>
  )
}

type Room = { width: number; height: number }

function Outline({ picked: { name, box, size }, scale, room }: { picked: Picked; scale: number; room: Room }) {
  const top = box.y * scale
  const below = (box.y + box.height) * scale
  return (
    <div className="pointer-events-none">
      <div
        className="absolute rounded-xs bg-primary/10 ring-2 ring-primary"
        style={{ left: box.x * scale, top, width: box.width * scale, height: box.height * scale }}
      />
      <div
        className="absolute max-w-full truncate rounded-md bg-primary px-1.5 py-0.5 text-xs text-primary-foreground"
        style={{
          left: Math.max(0, Math.min(box.x * scale, room.width - 160)),
          // Over it, or else under it, or in it where it is as high as the page.
          top: top >= 26 ? top - 26 : below + 26 <= room.height ? below + 6 : Math.max(0, top) + 6,
        }}
      >
        {name}{" "}
        <span className="opacity-75">
          {Math.round(size.width)} × {Math.round(size.height)}
        </span>
      </div>
    </div>
  )
}

/** What was written for an element that is not added yet, by session: another element, or the way back, keeps it. */
const written = new Map<string, string>()
let withPicture = true

function CommentCard({
  page,
  sessionId,
  picked,
  scale,
  room,
  onStep,
  onAdded,
  onSent,
  onCancel,
}: {
  page: LivePage
  sessionId: string
  picked: Picked
  scale: number
  room: Room
  onStep: (where: "around" | "inside") => void
  onAdded: () => void
  onSent: () => void
  onCancel: () => void
}) {
  const [comment, setComment] = useState(() => written.get(sessionId) ?? "")
  const [takesPicture, setTakesPicture] = useState(withPicture)
  const [element, setElement] = useState<PageElement>()
  const [doing, setDoing] = useState<"add" | "send">()
  const { node } = usePlace(sessionId)
  const queries = useQueryClient()
  const onScreen = useMediaQuery("(pointer: coarse)")
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    describeElement(page, picked.objectId).then(setElement, () => {})
  }, [page, picked.objectId])
  useEffect(() => {
    if (!onScreen) field.current?.focus({ preventScroll: true })
  }, [onScreen])

  const words = comment.trim()
  const card = useRef<HTMLFormElement>(null)
  /** Where on the screen its picture shows it. */
  const seenAt = () => {
    const stage = card.current?.offsetParent?.getBoundingClientRect()
    if (!stage) return undefined
    const { x, y, width, height } = aroundOf(picked.box, room.width / scale, room.height / scale)
    return { x: stage.x + x * scale, y: stage.y + y * scale, width: width * scale, height: height * scale }
  }
  const give = async (how: "add" | "send") => {
    if (doing || (how === "send" && !words)) return
    setDoing(how)
    try {
      const said = element ?? (await describeElement(page, picked.objectId))
      const picture = takesPicture && (await pictureOfPage(page, said.component ?? said.tag, picked.box))
      const selection = { url: withoutSecrets(page.view().url), comment: words, element: said }
      const attached = attachPictured(selection, picture ? await attach(picture) : [])
      if (how === "add") unsent.addAll(sessionId, attached, picture ? seenAt() : undefined)
      else {
        // Alone: what is in the composer is not finished yet.
        const prompt = promptOf({ text: "", attached })
        keepSent(queries, sessionId, prompt)
        await node.prompt(sessionId, prompt)
      }
      written.delete(sessionId)
      if (how === "add") onAdded()
      else onSent()
    } catch (error) {
      setDoing(undefined)
      tell(error as Error)
    }
  }

  const { box } = picked
  const top = box.y * scale
  const below = (box.y + box.height) * scale + GAP
  const fits = room.width >= CARD.width + 2 * GAP
  const above = (px: number) => `calc(${px}px + var(--page-foot, 0px))`
  // Under the element, or over it, or low in what is seen: the keyboard may have taken the element's place.
  const over = room.height - top + GAP
  const upright =
    below + CARD.height + GAP <= room.height
      ? { top: below }
      : { bottom: above(over >= GAP && over + CARD.height + GAP <= room.height ? over : GAP) }
  const place = {
    left: Math.max(GAP, Math.min(box.x * scale, room.width - CARD.width - GAP)),
    width: CARD.width,
    ...upright,
  }
  const what = element?.source?.split("/").at(-1) ?? element?.component ?? picked.name
  return (
    <form
      ref={card}
      data-slot="panel"
      aria-label="Comment on this element"
      className="absolute flex flex-col gap-2 bg-popover p-2 text-popover-foreground in-data-stack-keyboard:mb-5"
      style={fits ? place : { left: 0, right: 0, bottom: above(0) }}
      onSubmit={(e) => {
        e.preventDefault()
        void give("send")
      }}
    >
      <Textarea
        ref={field}
        aria-label="Comment"
        placeholder="What should change?"
        className="max-h-32 min-h-16"
        enterKeyHint={onScreen ? "enter" : "send"}
        value={comment}
        onChange={(e) => {
          setComment(e.target.value)
          written.set(sessionId, e.target.value)
        }}
        onKeyDown={(e) => {
          if (!enterSends(e.nativeEvent, onScreen)) return
          e.preventDefault()
          void give("send")
        }}
      />
      <div className="flex items-center gap-0.5">
        <span
          className="min-w-0 flex-1 truncate px-1.5 text-xs text-muted-foreground"
          title={element?.source ?? picked.name}
        >
          {what}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Wider"
          title="Wider"
          onClick={() => onStep("around")}
        >
          <MaximizeIcon />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Narrower"
          title="Narrower"
          onClick={() => onStep("inside")}
        >
          <MinimizeIcon />
        </Button>
        <Toggle
          size="sm"
          aria-label="With a picture"
          title="With a picture"
          className="w-7 px-0"
          pressed={takesPicture}
          onPressedChange={(on) => setTakesPicture((withPicture = on))}
        >
          <ImageIcon />
        </Toggle>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Cancel" title="Cancel" onClick={onCancel}>
          <XIcon />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Add to Context"
          title="Add to Context"
          aria-busy={doing === "add"}
          onClick={() => void give("add")}
        >
          <PlusIcon />
        </Button>
        <Button
          type="submit"
          size="icon-sm"
          className="ml-1"
          aria-label="Send"
          title="Send"
          disabled={!words}
          aria-busy={doing === "send"}
        >
          <ArrowUpIcon />
        </Button>
      </div>
    </form>
  )
}
