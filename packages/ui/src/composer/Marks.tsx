import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react"

import { placesOf, type Span } from "./places"

/** A name in the words that begins with a sign, and the icon that is drawn over the sign. Without one the sign stays. */
export type Mark = Span & { icon?: ReactNode }

type Props = { editor: RefObject<HTMLTextAreaElement | null>; text: string; marks: Mark[] }

type Drawn = { sign: DOMRect; lines: DOMRect[]; icon: ReactNode }

const boxOf = ({ x, y, width, height }: DOMRect) => ({ left: x, top: y, width, height })

/**
 * Names in the field as `Mention` draws them: a field can have no pictures, so their ground lies under its words and the
 * icons over them. The words stay the field's own.
 */
export function Marks({ editor, text, marks }: Props) {
  const [drawn, setDrawn] = useState<Drawn[]>([])
  const under = useRef<HTMLDivElement>(null)
  const over = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const field = editor.current
    if (!field) return
    const scroll = () => {
      for (const layer of [under.current, over.current])
        if (layer) layer.style.transform = `translateY(${-field.scrollTop}px)`
    }
    const draw = () => {
      const signs = placesOf(
        marks.map(({ from }) => ({ from, to: from + 1 })),
        field,
      )
      const lines = placesOf(marks, field)
      setDrawn(
        marks.flatMap(({ icon }, i) => {
          const sign = signs[i]?.[0]
          return sign ? [{ sign, lines: lines[i]!, icon }] : []
        }),
      )
      scroll()
    }
    draw()
    // It gets another width, or grows after this.
    const observer = new ResizeObserver(draw)
    observer.observe(field)
    field.addEventListener("scroll", scroll, { passive: true })
    // The font of the signs is there only once it was asked for.
    document.fonts.addEventListener("loadingdone", draw)
    return () => {
      observer.disconnect()
      field.removeEventListener("scroll", scroll)
      document.fonts.removeEventListener("loadingdone", draw)
    }
  }, [editor, text, marks])
  return (
    <>
      <div data-slot="composer-marks" data-under="" aria-hidden>
        <div ref={under}>
          {drawn.flatMap(({ lines }, i) =>
            lines.map((line, j) => <span key={`${i} ${j}`} data-slot="composer-mark" style={boxOf(line)} />),
          )}
        </div>
      </div>
      <div data-slot="composer-marks" aria-hidden>
        <div ref={over}>
          {drawn.map(
            ({ sign, icon }, i) =>
              icon && (
                <span key={i} data-slot="composer-mark-icon" style={boxOf(sign)}>
                  {icon}
                </span>
              ),
          )}
        </div>
      </div>
    </>
  )
}
