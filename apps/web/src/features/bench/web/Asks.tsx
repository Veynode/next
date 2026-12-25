import { Action, Actions, Button, Input } from "@veynode/ui"
import { type ReactNode, useRef, useState } from "react"

import type { Wants } from "./devices"
import type { Ask } from "./page"

type AsksProps = {
  asks: Exclude<Ask, { kind: "login" }>
  /** The keys go to it as it comes: not while the person writes somewhere else. */
  takesKeys: () => boolean
  onAnswer: (given: string | number | undefined) => void
}

/** What a page asks for in a window of the browser's own, which only its computer would show. */
export function Asks({ asks, takesKeys, onAnswer }: AsksProps) {
  const [hasKeys] = useState(takesKeys)
  if (asks.kind === "select")
    return (
      <Card label="Choose" onCancel={() => onAnswer(undefined)}>
        <div className="-m-1 max-h-72 overflow-y-auto p-1">
          <Actions>
            {asks.options.map(({ name, disabled }, i) => (
              <Action key={i} name={name} disabled={disabled} chosen={i === asks.chosen} onClick={() => onAnswer(i)} />
            ))}
          </Actions>
        </div>
      </Card>
    )
  if (asks.kind === "picks") return <Value type={asks.type} value={asks.value} hasKeys={hasKeys} onAnswer={onAnswer} />
  const { type, message, value } = asks
  if (type === "prompt")
    return <Value type="text" value={value} message={message} hasKeys={hasKeys} onAnswer={onAnswer} />
  return (
    <Card label="The page asks" onCancel={() => onAnswer(type === "alert" ? "" : undefined)}>
      <p className="max-h-60 overflow-y-auto px-1 text-sm wrap-anywhere whitespace-pre-wrap">
        {type === "beforeunload" ? "Leave this page? What you changed on it may be lost." : message}
      </p>
      <Answers
        label={type === "beforeunload" ? "Leave" : "OK"}
        onCancel={type === "alert" ? undefined : () => onAnswer(undefined)}
      />
    </Card>
  )

  function Answers({ label, onCancel }: { label: string; onCancel: (() => void) | undefined }) {
    return (
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button autoFocus={hasKeys} onClick={() => onAnswer("")}>
          {label}
        </Button>
      </div>
    )
  }
}

/** A press that comes sooner was meant for what was there before, such as the other one of two. */
const READ_MS = 500

/** A site wants to hear or to see the person. No key says yes to that by itself. */
export function MayUse({
  wants: { site, devices },
  onAnswer: onRead,
}: {
  wants: Wants
  onAnswer: (isAllowed: boolean | undefined) => void
}) {
  const [cameAt] = useState(() => performance.now())
  const onAnswer = (isAllowed: boolean | undefined) => {
    if (performance.now() - cameAt >= READ_MS) onRead(isAllowed)
  }
  const title = `${site.replace(/^https?:\/\//, "")} wants to use your ${devices.join(" and ")}`
  return (
    <Card label={title} onCancel={() => onAnswer(undefined)}>
      <p className="px-1 text-sm wrap-anywhere">{title}</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => onAnswer(false)}>
          Block
        </Button>
        <Button onClick={() => onAnswer(true)}>Allow</Button>
      </div>
    </Card>
  )
}

/** A field of the page's, or what its script wants to know. */
function Value({
  type,
  value: first,
  message,
  hasKeys,
  onAnswer,
}: {
  type: string
  value: string
  message?: string
  hasKeys: boolean
  onAnswer: AsksProps["onAnswer"]
}) {
  const [value, setValue] = useState(first)
  return (
    <Card label={message ?? "Choose"} onCancel={() => onAnswer(undefined)}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          onAnswer(value)
        }}
      >
        {message && <p className="px-1 text-sm wrap-anywhere whitespace-pre-wrap">{message}</p>}
        <Input
          type={type}
          aria-label={message ?? "Value"}
          autoFocus={hasKeys}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => onAnswer(undefined)}>
            Cancel
          </Button>
          <Button type="submit">OK</Button>
        </div>
      </form>
    </Card>
  )
}

/** Over the page only: the rest of the app goes on. */
export function Card({ label, onCancel, children }: { label: string; onCancel: () => void; children: ReactNode }) {
  /** It may come up under a finger, and lifting that is no answer to it. */
  const isPressed = useRef(false)
  return (
    <div
      className="absolute inset-0 grid place-items-center bg-foreground/10 p-4 pb-[calc(16px+var(--page-foot,0px))]"
      onPointerDownCapture={() => {
        isPressed.current = true
      }}
      onClickCapture={(e) => {
        if (isPressed.current || e.detail === 0) return
        e.preventDefault()
        e.stopPropagation()
      }}
      onClick={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div
        role="dialog"
        data-slot="panel"
        aria-label={label}
        className="flex w-full max-w-80 flex-col gap-4 bg-popover p-3 text-popover-foreground"
        onKeyDown={(e) => {
          if (e.key !== "Escape") return
          e.stopPropagation()
          onCancel()
        }}
      >
        {children}
      </div>
    </div>
  )
}
