import { useMutation } from "@tanstack/react-query"
import type { Session } from "@veynode/protocol"
import { Input } from "@veynode/ui"
import { useRef } from "react"
import { flushSync } from "react-dom"

import { usePlace } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { useShake } from "../../shell/use-shake"
import { SuggestTitle } from "./SuggestTitle"

/** A session's title in its own place, to be written over. Enter and a press elsewhere keep what is written, Escape does not. */
export function TitleField({
  session,
  className = "",
  onDone,
}: {
  session: Session
  className?: string
  onDone: () => void
}) {
  const over = useRef(false)
  const rename = useMutation(nodeMutation("session/rename", usePlace(session.id).node))
  const field = useShake(rename.error)

  const leave = (field: HTMLInputElement, byKey: boolean) => {
    over.current = true
    const around = field.closest("[role=listitem], h1")
    flushSync(onDone)
    // To what stands there again.
    if (byKey) around?.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true })
  }
  const keep = (field: HTMLInputElement, byKey: boolean) => {
    if (over.current) return
    const title = field.value.trim()
    if (!title || title === session.title) return leave(field, byKey)
    over.current = true
    rename.mutate(
      { sessionId: session.id, title },
      {
        onSuccess: () => leave(field, byKey),
        // What was written stays, to try again.
        onError: () => (over.current = false),
      },
    )
  }
  return (
    <>
      <Input
        ref={field}
        autoFocus
        aria-label="Title"
        data-field=""
        data-bare=""
        // It looks as the title does: what is around it says that it is a field. On a touch screen Safari zooms in on
        // anything smaller than 16px.
        className={`-mx-1.5 px-1.5 [--control:28px] md:text-sm pointer-coarse:text-base ${className}`}
        enterKeyHint="done"
        maxLength={200}
        defaultValue={session.title}
        // All of it, and a long one from its start.
        onFocus={(e) => {
          const field = e.target
          field.select()
          requestAnimationFrame(() => (field.scrollLeft = 0))
        }}
        // The window that loses the focus gives it back.
        onBlur={(e) => document.hasFocus() && keep(e.target, false)}
        onKeyDown={(e) => {
          // These keys are the input method's while it is choosing a word.
          if (e.nativeEvent.isComposing || e.keyCode === 229) return
          if (e.key === "Enter") keep(e.currentTarget, true)
          else if (e.key === "Escape" && !over.current) leave(e.currentTarget, true)
          else return
          e.preventDefault()
        }}
        // The browser's own menu, to paste: around it is one of ours, which also listens on the document.
        onContextMenu={(e) => {
          e.stopPropagation()
          e.nativeEvent.stopImmediatePropagation()
        }}
      />
      <SuggestTitle
        session={session}
        field={field}
        className="-my-1"
        onTitle={(title) => {
          field.current!.value = title
          field.current!.scrollLeft = 0
        }}
      />
    </>
  )
}
