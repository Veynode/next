import { type RefObject, useEffect, useEffectEvent } from "react"

/** A part of the page that can be looked through. */
type Finder = {
  box: RefObject<Element | null>
  /** It is what the page is about: the keys are for it as well while the focus is in none of them. */
  isMain: boolean
  find: () => void
}

const finders = new Set<Finder>()

/** The shortcut opens the search of this part, while it is shown and `canFind`, and the focus is in it. */
export function useFinder(box: RefObject<Element | null>, canFind: boolean, isMain: boolean, onFind: () => void) {
  const find = useEffectEvent(onFind)
  useEffect(() => {
    if (!canFind) return
    const finder = { box, isMain, find: () => find() }
    finders.add(finder)
    return () => void finders.delete(finder)
  }, [box, canFind, isMain])
}

/** The bar has the focus, and nothing in it is left to select: whoever asks again wants the browser's own search. */
function isAskedAgain(at: Element | null): boolean {
  if (!(at instanceof HTMLInputElement) || !at.closest('[data-slot="find-bar"]')) return false
  return at.selectionStart === 0 && at.selectionEnd === at.value.length
}

/** What the shortcut is for now. Undefined where it is left to the browser. */
export function finderHere(): (() => void) | undefined {
  const at = document.activeElement
  if (isAskedAgain(at)) return undefined
  const all = [...finders].filter(({ box }) => box.current?.checkVisibility())
  const around = all.filter(({ box }) => box.current!.contains(at))
  // The innermost one.
  const own = around.find(
    (one) => !around.some((other) => other !== one && one.box.current!.contains(other.box.current)),
  )
  return (own ?? all.find(({ isMain }) => isMain))?.find
}
