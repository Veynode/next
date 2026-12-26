import { type Attachment } from "@veynode/chat/log"
import { settle } from "@veynode/ui"
import { useEffect } from "react"

import { type AddedFrom, chatOf, unsent } from "../data/unsent"

/** The page of a new chat is drawn by then, and one that lies over the composer is gone, or nobody waits any more. */
const DRAWN_MS = 2000
/** As long and as curved as from another app: apps/node/src/main/window/flight.ts. */
const FLY_MS = 380
/** On a phone the page has just changed as well, and the eye has to find it first. */
const LEAD_MS = 750
const CURVES = {
  size: "cubic-bezier(.3, .7, .1, 1)",
  left: "cubic-bezier(.45, 0, .2, 1)",
  top: "cubic-bezier(.5, -.12, .3, 1)",
}
/** A press that is longer ago has nothing to do with it. */
const PRESSED_MS = 10_000

type Landing = {
  box: DOMRect
  /** The card, or the picture in it. */
  place: HTMLElement
  /** It is shown from now on, and gives way a little. */
  arrive: () => void
}

const frame = () => new Promise(requestAnimationFrame)

function placeOf(chat: string, one: Attachment): HTMLElement | undefined {
  const at = unsent.of(chat).attached.indexOf(one)
  if (at < 0) return undefined
  const cards = document.querySelectorAll<HTMLElement>(
    `[data-chat="${CSS.escape(chatOf(chat))}"] [data-attached="${at}"]`,
  )
  const card = [...cards].find((card) => card.offsetWidth > 0) ?? cards[0]
  return card?.querySelector<HTMLElement>("[data-picture]") ?? card
}

/** Nothing moves it any more, and nothing lies over it. */
function isSeen(place: HTMLElement, box: DOMRect): boolean {
  const over = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
  return over !== null && (place.contains(over) || over.contains(place))
}

/** Where the card of this one is in the composer, which has an empty place for it until it arrives. */
export async function landingOf(chat: string, one: Attachment): Promise<Landing | undefined> {
  const until = performance.now() + DRAWN_MS
  let place: HTMLElement | undefined
  let hidden: Animation | undefined
  let last: DOMRect | undefined
  while (performance.now() < until) {
    await frame()
    // It was sent or taken out.
    if (!unsent.of(chat).attached.includes(one)) break
    const now = placeOf(chat, one)
    if (now !== place) {
      hidden?.cancel()
      hidden = now?.animate({ opacity: [0, 0] }, { duration: Number.POSITIVE_INFINITY })
      place = now
      last = undefined
    }
    if (!place) continue
    const box = place.getBoundingClientRect()
    if (box.width > 0 && box.x === last?.x && box.y === last.y) {
      if (isSeen(place, box)) {
        const [landed, hiding] = [place, hidden]
        const arrive = () => {
          hiding?.cancel()
          settle(landed)
        }
        return { box, place, arrive }
      }
      // Below many others, or above what the page shows.
      if (box.top < 0 || box.bottom > innerHeight) place.scrollIntoView({ block: "nearest" })
    }
    last = box
  }
  hidden?.cancel()
  return undefined
}

/** Over everything, dialogs too, and in nobody's way. */
function raise(what: HTMLElement, box: Pick<DOMRect, "x" | "y" | "width" | "height">): HTMLElement {
  const sky = document.createElement("div")
  sky.popover = "manual"
  sky.ariaHidden = "true"
  sky.inert = true
  sky.style.cssText =
    "position:fixed;inset:0;width:auto;height:auto;margin:0;border:0;padding:0;overflow:clip;background:none;pointer-events:none"
  what.style.cssText += `;position:absolute;margin:0;max-width:none;box-sizing:border-box;left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px`
  sky.append(what)
  document.body.append(sky)
  sky.showPopover()
  return sky
}

const pictureIn = ({ content, pictures }: Attachment) => (content.type === "image" ? content : pictures?.[0])

/** What was just added goes from where it was into its card. */
async function flyIn(chat: string, one: Attachment, from: AddedFrom | undefined, ms: number): Promise<void> {
  const picture = pictureIn(one)
  let what: HTMLElement | undefined
  let sky: HTMLElement | undefined
  let landing: Landing | undefined
  try {
    // A picture is lifted at once from where the same is seen.
    if (picture && from && "width" in from) {
      const img = new Image()
      img.src = `data:${picture.mimeType};base64,${picture.data}`
      img.style.cssText =
        "object-fit:cover;object-position:center top;border-radius:8px;box-shadow:0 16px 40px rgb(0 0 0/.3)"
      await img.decode()
      sky = raise(img, from)
      what = img
    }
    landing = await landingOf(chat, one)
    if (!landing) {
      await what?.animate({ opacity: [1, 0] }, { duration: 200, fill: "forwards" }).finished
      return
    }
    const { box, place } = landing
    if (!what) {
      if (!from) return
      // Anything else is its card from the beginning.
      what = place.cloneNode(true) as HTMLElement
      what.querySelector('[data-slot="composer-remove"]')?.remove()
      for (const name of ["data-attached", "data-picture"]) what.removeAttribute(name)
      const x = from.x + ("width" in from ? from.width : 0) / 2 - box.width / 2
      const y = from.y + ("height" in from ? from.height : 0) / 2 - box.height / 2
      const { innerWidth, innerHeight } = window
      const start = {
        ...{
          x: Math.max(8, Math.min(x, innerWidth - box.width - 8)),
          y: Math.max(8, Math.min(y, innerHeight - box.height - 8)),
        },
        ...{ width: box.width, height: box.height },
      }
      sky = raise(what, start)
      what.style.background = "var(--popover)"
      what.style.borderRadius = "10px"
      what.animate({ opacity: [0, 1], scale: ["0.8", "1"] }, { duration: 140, easing: "ease-out" })
    }
    // Cut and rounded as the one there, or it would jump when that takes its place.
    const there = getComputedStyle(place.querySelector("img") ?? place)
    const corner = picture ? getComputedStyle(place).borderRadius : what.style.borderRadius
    if (picture) what.style.objectPosition = there.objectPosition
    const { style } = what
    const go = (names: ("left" | "top" | "width" | "height" | "borderRadius")[], to: string[], easing: string) =>
      what!.animate(Object.fromEntries(names.map((name, i) => [name, [style[name], to[i]!]])), {
        ...{ duration: ms, easing, fill: "forwards" },
      }).finished
    // Apart, so that it goes in a curve: first it gets small, and then it falls into its place.
    await Promise.all([
      go(["width", "height", "borderRadius"], [`${box.width}px`, `${box.height}px`, corner], CURVES.size),
      go(["left"], [`${box.x}px`], CURVES.left),
      go(["top"], [`${box.y}px`], CURVES.top),
    ])
  } finally {
    landing?.arrive()
    sky?.remove()
  }
}

/**
 * Whatever a part of the app adds to a composer flies there: from where it says, or from where the person pressed.
 * On a phone, `wide` false, only what says that the composer is in sight (`phone`): often it is on another page.
 */
export function useFlyIn(wide: boolean) {
  useEffect(() => {
    let pressed: { x: number; y: number; at: number } | undefined
    const press = ({ clientX: x, clientY: y }: PointerEvent) => void (pressed = { x, y, at: performance.now() })
    window.addEventListener("pointerdown", press, true)
    const unlisten = unsent.onAdded((chat, one, from) => {
      const phone = from && "phone" in from ? from.phone : undefined
      if (!wide && !phone) return
      if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return
      // A press in an App or in a page is not heard here.
      const { activeElement } = document
      const isInFrame = activeElement instanceof HTMLIFrameElement
      const isJustNow = pressed && performance.now() - pressed.at < PRESSED_MS
      const last = isInFrame ? activeElement.getBoundingClientRect() : isJustNow ? pressed : undefined
      const start =
        from ??
        (last && {
          x: last.x + ("width" in last ? last.width / 2 : 0),
          y: last.y + ("height" in last ? last.height / 2 : 0),
        })
      flyIn(chat, one, start, !wide && phone === "leads" ? LEAD_MS : FLY_MS).catch(() => {})
    })
    return () => {
      window.removeEventListener("pointerdown", press, true)
      unlisten()
    }
  }, [wide])
}
