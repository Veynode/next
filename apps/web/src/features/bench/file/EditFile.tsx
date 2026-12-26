import type { VirtualListHandle, VirtualListPosition } from "@veynode/virtual-list"
import { CodeEditor, type CodeEditorHandle } from "@veynode/ui"
import { useMode } from "@veynode/navigation/react"
import { type RefObject, useEffect, useEffectEvent, useImperativeHandle, useRef } from "react"

type EditFileProps = {
  path: string
  text: string
  /** What scrolls. */
  area: RefObject<HTMLDivElement | null>
  /** For what is looked for in it. */
  list: RefObject<VirtualListHandle | null>
  field: RefObject<HTMLTextAreaElement | null>
  /** Where it was left, or read. */
  place: VirtualListPosition | undefined
  onPlace: (place: VirtualListPosition) => void
  onChange: (text: string) => void
  onSave: () => void
}

/** A text to write in. */
export function EditFile({ path, text, area, list, field, place, onPlace, ...on }: EditFileProps) {
  const phone = useMode() === "stack"
  const lines = useRef<CodeEditorHandle>(null)
  useImperativeHandle(list, () => {
    const by = (px: number) => {
      if (area.current) area.current.scrollTop += px
    }
    return {
      scrollTo: (line) => {
        const view = area.current
        if (view) view.scrollTop = (lines.current?.topOf(Number(line)) ?? 0) - view.clientHeight / 3
      },
      scrollToEnd: () => by(area.current?.scrollHeight ?? 0),
      hold: (element, up = 0) => element && by(up),
    }
  }, [area])
  // On a phone the person first taps where they want to write.
  const begin = useEffectEvent(() => {
    if (phone || !field.current) return
    const at = place ? text.split("\n", Number(place.key) - 1).join("\n").length + (Number(place.key) > 1 ? 1 : 0) : 0
    field.current.focus({ preventScroll: true })
    field.current.setSelectionRange(at, at)
  })
  useEffect(() => begin(), [])
  // What comes or goes over it, such as the word that somebody else changed the file, leaves the lines where they are.
  useEffect(() => {
    const view = area.current!
    const topOf = () => (view.offsetParent as HTMLElement | null)?.offsetTop ?? 0
    let top = topOf()
    const observer = new ResizeObserver(() => {
      if (view.clientHeight === 0) return
      view.scrollTop += topOf() - top
      top = topOf()
    })
    observer.observe(view)
    return () => observer.disconnect()
  }, [area])
  return (
    <div
      ref={area}
      data-slot="code-scroll"
      // Down through the lines the keyboard stays, as in a field that scrolls by itself.
      data-stack-text=""
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      <CodeEditor
        ref={field}
        handle={lines}
        label="File"
        path={path}
        value={text}
        place={place && { line: Number(place.key), top: place.top }}
        onPlace={({ line, top }) => onPlace({ key: String(line), top })}
        {...on}
      />
    </div>
  )
}
