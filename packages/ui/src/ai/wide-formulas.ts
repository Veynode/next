import { type RefObject, useLayoutEffect, useRef } from "react"

/**
 * A formula in a line breaks where TeX lets it. A part of it that is wider than the text by itself, such as a long
 * fraction on a phone, makes it scroll (`data-wide`), or the page would. Only the browser knows how wide one is.
 */
export function useWideFormulas(some: boolean): RefObject<HTMLDivElement | null> {
  const response = useRef<HTMLDivElement>(null)
  // After each render: more of the answer may have come.
  useLayoutEffect(() => {
    if (some && response.current) mark(response.current)
  })
  useLayoutEffect(() => {
    const element = response.current
    if (!some || !element) return
    const observer = new ResizeObserver(() => mark(element))
    observer.observe(element)
    return () => observer.disconnect()
  }, [some])
  return response
}

function mark(response: HTMLElement): void {
  const formulas = [...response.querySelectorAll<HTMLElement>(".katex")]
  // All are measured before one is changed, so that the browser lays them out once.
  const wide = formulas.map((formula) => {
    const parts = [...formula.querySelectorAll<HTMLElement>(":scope > .katex-html > .katex-base")]
    const line = formula.parentElement?.closest("p, li, h1, h2, h3, h4, h5, h6, [data-slot=response-cell]")
    return !!line && parts.some((part) => part.offsetWidth > line.clientWidth)
  })
  formulas.forEach((formula, i) => formula.toggleAttribute("data-wide", wide[i]))
}
