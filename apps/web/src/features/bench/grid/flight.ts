import { duration, ease } from "@veynode/ui"

import { RATIO } from "./sights"

type Box = { left: number; top: number; width: number; height: number }
type Stage = {
  /** The grid. What flies is drawn in it, over the cards. */
  root: HTMLElement
  list: HTMLElement
  card: HTMLElement
  frame: HTMLElement
  /** Where the tab is on its page. */
  page: Box
  /** How it looks there. Without one it is the icon of its card, and only the page fades. */
  picture: HTMLCanvasElement | string | undefined
}
type Flight = {
  /** Towards the page, from wherever it is. Resolves when it is there. */
  land: () => Promise<void>
  /** It has not come to its end. */
  isUnderway: () => boolean
  cancel: () => void
}

const CORNER = 22
/** The page is where its picture is, but not the same to the last dot. */
const DISSOLVE_MS = 90
/** An icon is not like its page at all. */
const FADE_MS = 160

const make = (name: string, style: Partial<CSSStyleDeclaration>) => {
  const element = document.createElement("div")
  element.dataset[name] = ""
  Object.assign(element.style, style)
  return element
}

/**
 * Between the page and the grid, as if one moved away from a wall of tabs: the page gets smaller until it is its card,
 * and the others come in from the sides by the same movement. The page is one picture that is never seen through, cut
 * from below to the shape of the card. Transforms and opacity do nearly all of it: the phone's graphics move them.
 */
export function fly({ root, list, card, frame, page, picture }: Stage, isLeaving: boolean): Flight {
  const at = frame.getBoundingClientRect()
  const ground = root.getBoundingClientRect()
  const cards = list.getBoundingClientRect()
  const scale = page.width / at.width
  /** Of the card, as large as the page. */
  const kept = page.width * RATIO
  const height = Math.max(page.height, kept)
  const cut = height - kept

  // The window goes up by what is cut, and its content down by as much: so only its lower edge moves.
  const flyer = make("flyer", { height: `${height}px` })
  const pane = make("flyerPane", {})
  const sheet = make("flyerSheet", {})
  sheet.style.background = getComputedStyle(frame).backgroundColor
  sheet.append(contentOf(frame, picture, page.width, kept, scale))
  pane.append(sheet)
  flyer.append(pane)
  // A card that is scrolled half under the title stays under it.
  const sky = make("sky", {
    left: `${page.left - ground.left}px`,
    top: `${page.top - ground.top}px`,
    width: `${page.width}px`,
  })
  sky.append(flyer)
  root.append(sky)
  card.dataset.flies = ""

  const how = {
    duration: duration.travel * 1000,
    easing: `cubic-bezier(${ease.morph.join()})`,
    fill: "both",
  } as const
  const there = `translate(${at.left - page.left}px, ${at.top - page.top}px) scale(${1 / scale})`
  // Seen from the page the card is as large as that, and the other cards by as much larger around it.
  const near = `translate(${page.left - cards.left - (at.left - cards.left) * scale}px, ${
    page.top - cards.top - (at.top - cards.top) * scale
  }px) scale(${scale})`
  // Turned round, not played backwards: it sets off at once and comes to rest slowly in both directions.
  const way = <T>(from: T, to: T): T[] => (isLeaving ? [to, from] : [from, to])
  const corners = { borderRadius: way("0px", `${CORNER * scale}px`) }
  const moves = [
    flyer.animate({ transform: way("none", there) }, how),
    pane.animate({ transform: way("none", `translateY(${-cut}px)`) }, how),
    sheet.animate({ transform: way("none", `translateY(${cut}px)`) }, how),
    // By themselves: with them in one animation the browser would draw each step of the movement too.
    pane.animate(corners, how),
    sheet.animate(corners, how),
    list.animate({ transform: way(near, "none") }, how),
  ]
  for (const part of root.querySelectorAll("[data-arrives]"))
    moves.push(part.animate({ opacity: way(0, 1) }, { ...how, easing: "linear" }))
  let isOver = false
  const clear = () => {
    isOver = true
    for (const move of moves) move.cancel()
    sky.remove()
    delete card.dataset.flies
  }

  if (!isLeaving) {
    // The page would be gone at once under an icon.
    if (picture === undefined) root.animate({ opacity: [0, 1] }, FADE_MS)
    moves[0]!.finished.then(
      () => isLeaving || clear(),
      () => {},
    )
  }

  return {
    land: async () => {
      if (!isLeaving) for (const move of moves) move.reverse()
      isLeaving = true
      try {
        await moves[0]!.finished
        const last = { duration: picture === undefined ? FADE_MS : DISSOLVE_MS, fill: "forwards" } as const
        await root.animate({ opacity: [1, 0] }, last).finished
      } catch {
        // It was cancelled: nobody waits for it.
      }
    },
    isUnderway: () => !isOver,
    cancel: clear,
  }
}

function contentOf(
  frame: HTMLElement,
  picture: Stage["picture"],
  width: number,
  height: number,
  scale: number,
): HTMLElement {
  if (picture instanceof HTMLCanvasElement) return picture
  if (picture !== undefined) {
    const image = new Image()
    // Else its place is empty for the first moment.
    image.decoding = "sync"
    image.src = picture
    return image
  }
  const copy = frame.cloneNode(true) as HTMLElement
  Object.assign(copy.style, { width: `${width / scale}px`, height: `${height / scale}px`, scale: String(scale) })
  Object.assign(copy.style, { background: "none", boxShadow: "none" })
  return copy
}
