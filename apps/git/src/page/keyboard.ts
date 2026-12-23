import { notify } from "./host"

/** Where the middle of a field has to be as it takes focus, in px below the top of the page. */
let middle: number | undefined

/**
 * iOS pans the window to a field that takes focus, from where the field stands at that moment. Veynode makes room for
 * the keyboard by itself and takes that pan back, so the whole page would jump. For the length of the event the field
 * is therefore shown where iOS wants it, which Veynode says, and is back in its place before anything is drawn. Under
 * another host nothing is said, and iOS does as it always does.
 */
export function holdFieldsAt(next: number): void {
  if (middle === undefined) {
    document.addEventListener("focusin", ({ target }) => {
      if (!isField(target)) return
      hold(target)
      notify("veynode/notifications/typing", { typing: true })
    })
    // Or Veynode takes its room back only once the keyboard has gone.
    document.addEventListener("focusout", ({ target, relatedTarget }) => {
      if (isField(target) && !isField(relatedTarget)) notify("veynode/notifications/typing", { typing: false })
    })
  }
  middle = next
}

const isField = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLElement && el.matches("input:not([type=checkbox]), textarea")

function hold(target: HTMLElement): void {
  const { top, height } = target.getBoundingClientRect()
  const { style } = target
  const { transform, transition } = style
  style.transition = "none"
  style.transform = `translateY(${Math.round(middle! - top - height / 2)}px)`
  let held = true
  const release = () => {
    if (!held) return
    held = false
    style.transform = transform
    // In its place before its own transition applies again, or it would glide there.
    void target.offsetHeight
    style.transition = transition
  }
  // Whichever is first.
  setTimeout(release)
  requestAnimationFrame(release)
}
