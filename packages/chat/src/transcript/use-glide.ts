import { duration, ease } from "@veynode/ui"
import { type RefObject, useLayoutEffect, useMemo, useRef } from "react"

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * It begins with the next frame, or with the one that is being made (`inFrame`). Left to itself, Safari begins each
 * animation when it likes, and two that are made for the same thing come apart.
 */
function animate(el: Element, frames: Keyframe[], { ms, inFrame = false }: { ms: number; inFrame?: boolean }) {
  const animation = el.animate(frames, ms)
  animation.pause()
  const begin = () => {
    if (animation.playState === "paused") animation.startTime = document.timeline.currentTime
  }
  if (inFrame) begin()
  else requestAnimationFrame(begin)
  return animation
}

/**
 * The list goes to its end at once, and what is in it is drawn as if it glided there: `by` px from where it
 * was to where it is. More that comes on the way is added to what is left. `content` needs a parent that
 * clips it, as it hangs out below on its way.
 */
export function useGlide(content: RefObject<HTMLElement | null>) {
  const running = useRef<Animation>(undefined)
  return useMemo(() => {
    // "none" when it is there.
    const leftOf = (el: Element) => Number.parseFloat(getComputedStyle(el).translate.split(" ")[1] ?? "") || 0
    /** Returns how much lower it was drawn than it is now. */
    const stop = () => {
      const left = content.current ? leftOf(content.current) : 0
      running.current?.cancel()
      return left
    }
    return {
      stop,
      by(px: number, most: number) {
        const el = content.current
        if (!el || still()) return
        const left = stop()
        if (Math.abs(px) > most) return
        // Further than that no rows are drawn.
        const from = Math.max(-most, Math.min(most, left + px))
        if (Math.abs(from) < 1) return
        running.current = animate(el, slide(`0 ${from}px`, curve(ease.out)), {
          ms: duration.glide * 1000,
        })
      },
    }
  }, [content])
}

/** A box that is as wide as its words glides to its new width when they change, also from the middle of a glide. */
export function useWidthGlide(box: RefObject<HTMLElement | null>, words: string | undefined) {
  const width = useRef<number>(undefined)
  const running = useRef<Animation>(undefined)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const isGliding = running.current?.playState === "running" || running.current?.playState === "paused"
    const from = isGliding ? el.offsetWidth : width.current
    running.current?.cancel()
    const to = el.offsetWidth
    width.current = to
    if (from === undefined || from === to || still()) return
    const easing = curve(ease.morph)
    running.current = animate(el, [{ width: `${from}px`, easing }, { width: `${to}px` }], { ms: duration.glide * 1000 })
  }, [box, words])
}

const curve = (points: readonly number[]) => `cubic-bezier(${points.join(",")})`
const slide = (from: string, easing: string): Keyframe[] => [{ translate: from, easing }, { translate: "0 0" }]

/** A sent message rises to its place from where its words stood in the composer, with the pictures it has. */
export function lift(row: Element, words: Element, inFrame: boolean) {
  const content = row.querySelector('[data-slot="message-content"]')
  // Without words the last picture is what rises from there.
  const last = content?.lastElementChild
  const picture = last?.matches('[data-slot="sent-pictures"]') ? last.lastElementChild : last
  const said = content?.querySelector('[data-slot="bubble"]') ?? picture
  if (!content || !said || still()) return
  const b = said.getBoundingClientRect()
  const w = words.getBoundingClientRect()
  const from = `${w.left + 4 - b.left}px ${w.top + w.height / 2 - (b.top + b.height / 2)}px`
  animate(content, slide(from, curve(ease.out)), { ms: duration.pop * 1000, inFrame })
}

const POP = curve(ease.spring)

/** A reply grows out of its speaker's lower corner, and is opaque before it has its size. */
export function grow(row: Element, inFrame: boolean) {
  const message = row.querySelector<HTMLElement>('[data-slot="message"]')
  if (!message || still()) return
  message.style.transformOrigin = "0 100%"
  const small = { opacity: 0, translate: "0 8px", scale: "0.94", easing: POP }
  animate(message, [small, { opacity: 1, offset: 0.6, easing: POP }, { opacity: 1, translate: "0 0", scale: "1" }], {
    ms: duration.pop * 1000,
    inFrame,
  })
}
