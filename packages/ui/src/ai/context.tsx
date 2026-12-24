import { ChevronDownIcon } from "lucide-react"
import { useState } from "react"

import { useIsMobile } from "../hooks/use-mobile"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../primitives/dialog"
import { Popover, PopoverContent, PopoverTrigger } from "../primitives/popover"
import { Skeleton } from "../primitives/skeleton"

const RADIUS = 7
const LENGTH = 2 * Math.PI * RADIUS
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 })
/** The largest parts have a colour, the others are grey. */
const COLORS = ["#318afc", "#f97334", "#12b886", "#f5a800"]
const GREY = "#8b8b92"
const BUFFER = "var(--faint)"
const FREE = "var(--secondary)"

type ContextPart = {
  name: string
  tokens: number
  /** `buffer` is kept free, `free` is what is left. */
  kind: "used" | "buffer" | "free"
  /** What is in it, by name. */
  items: { name: string; tokens: number }[]
}
type ContextDetails = { used: number; size: number; parts: ContextPart[] }

type Limit = {
  name: string
  /** Under its name, such as when it resets. */
  detail?: string | undefined
  /** How much of it is used, of 100. */
  percent?: number | undefined
  /** What is said at the end of the line. */
  value: string
  /** Nothing is left of it. */
  reached?: boolean | undefined
}

export type ContextProps = {
  used: number
  size: number
  /** What is in it, as it was read last. Null: that is not known. Undefined: it was not read yet. */
  details: ContextDetails | null | undefined
  /** It could not be read. */
  failed?: boolean | undefined
  /** Of the account, under that. Null or none: nothing is said of them. Undefined: they were not read yet. */
  limits?: Limit[] | null | undefined
  /** Each time it is opened: what is in it is to be read again. */
  onOpen?: (() => void) | undefined
}

/**
 * AI Elements' Context: a ring that fills as the conversation takes up the model's context, and what fills it on a
 * click: beside the ring, or on a phone in a dialog.
 */
export function Context({ used, size, details, failed = false, limits, onOpen }: ContextProps) {
  const phone = useIsMobile()
  const now = details ?? { used, size }
  const label = `${Math.round(part(used, size) * 100)}% of the context used`
  const title = `${Math.round(part(now.used, now.size) * 100)}% of context used`
  const amount = `${compact.format(now.used)} / ${compact.format(now.size)}`
  const onOpenChange = (open: boolean) => open && onOpen?.()
  const ring = (
    <svg viewBox="0 0 18 18" width={18} height={18} fill="none" strokeWidth={2} aria-hidden="true">
      <circle cx={9} cy={9} r={RADIUS} stroke="currentColor" opacity={0.2} />
      <circle
        cx={9}
        cy={9}
        r={RADIUS}
        stroke="currentColor"
        strokeLinecap="round"
        strokeDasharray={LENGTH}
        strokeDashoffset={LENGTH * (1 - part(used, size))}
        transform="rotate(-90 9 9)"
      />
    </svg>
  )
  const content = (
    <>
      <Bar {...now} parts={details?.parts} />
      {failed ? (
        <p role="alert" className="mt-3 text-sm text-muted-foreground">
          What is in it cannot be read now.
        </p>
      ) : (
        details !== null && <Parts details={details} />
      )}
      <Limits limits={limits} />
    </>
  )
  if (phone)
    return (
      <Dialog onOpenChange={onOpenChange}>
        <DialogTrigger data-slot="context" aria-label={label}>
          {ring}
        </DialogTrigger>
        <DialogContent className="gap-0">
          <DialogHeader className="pr-10">
            <DialogTitle className="leading-normal">{title}</DialogTitle>
            <DialogDescription className="tabular-nums">{amount}</DialogDescription>
          </DialogHeader>
          {content}
        </DialogContent>
      </Dialog>
    )
  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger data-slot="context" aria-label={label}>
        {ring}
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        aria-label="Context"
        className="max-h-[min(28rem,var(--available-height))] w-80 max-w-(--available-width) overflow-y-auto"
      >
        <div className="flex items-baseline justify-between gap-2">
          <p className="font-medium">{title}</p>
          <p className="text-sm text-muted-foreground tabular-nums">{amount}</p>
        </div>
        {content}
      </PopoverContent>
    </Popover>
  )
}

const part = (tokens: number, size: number) => (size > 0 ? Math.min(tokens / size, 1) : 0)

/** The parts as they are drawn: what is used from the largest down, then what is not. */
function drawn(parts: ContextPart[]) {
  const used = parts.filter(({ kind }) => kind === "used").toSorted((a, b) => b.tokens - a.tokens)
  return {
    used: used.map((one, i) => ({ ...one, color: COLORS[i] ?? GREY })),
    rest: parts
      .filter(({ kind }) => kind !== "used")
      .map((one) => ({ ...one, color: one.kind === "buffer" ? BUFFER : FREE })),
  }
}

function Bar({ used, size, parts }: { used: number; size: number; parts: ContextPart[] | undefined }) {
  const pieces = parts
    ? [...drawn(parts).used, ...drawn(parts).rest.filter(({ kind }) => kind === "buffer")]
    : [{ name: "Used", tokens: used, color: COLORS[0] }]
  return (
    <div
      aria-hidden="true"
      className="mt-2.5 flex h-1.5 gap-px overflow-hidden rounded-full"
      style={{ background: FREE }}
    >
      {pieces.map(({ name, tokens, color }) => (
        <span key={name} className="min-w-0.5" style={{ width: `${part(tokens, size) * 100}%`, background: color }} />
      ))}
    </div>
  )
}

function Parts({ details }: { details: ContextDetails | undefined }) {
  if (!details)
    return (
      <div aria-busy="true" className="mt-4 flex flex-col gap-3">
        {["w-40", "w-28", "w-32", "w-24"].map((width) => (
          <Skeleton key={width} className={`h-3 ${width}`} />
        ))}
      </div>
    )
  const { used, rest } = drawn(details.parts)
  return (
    <>
      <ul className="mt-3 flex flex-col">
        {used.map((one) => (
          <Part key={one.name} part={one} size={details.size} />
        ))}
      </ul>
      <ul className="mt-2 flex flex-col border-t border-border/50 pt-2">
        {rest.map((one) => (
          <Part key={one.name} part={one} size={details.size} />
        ))}
      </ul>
    </>
  )
}

function Limits({ limits }: { limits: Limit[] | null | undefined }) {
  if (limits?.length === 0 || limits === null) return null
  return (
    <section aria-label="Plan usage" aria-busy={!limits} className="mt-3 border-t border-border/50 pt-3">
      <p className="mb-2 font-medium">Plan usage</p>
      {limits ? (
        <UsageLines lines={limits} />
      ) : (
        <div className="flex flex-col gap-3 pt-1">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-3 w-28" />
        </div>
      )}
    </section>
  )
}

/** How much of each is used: its name, a bar where there is a limit, and a quiet line under that. */
export const UsageLines = ({ lines }: { lines: Limit[] }) => (
  <ul className="flex flex-col gap-3 text-sm">
    {lines.map(({ name, detail, percent: used, value, reached }) => (
      <li key={name}>
        <div className="flex justify-between gap-3">
          <span className="min-w-0 truncate" title={name}>
            {name}
          </span>
          <span className={`flex-none tabular-nums ${reached ? "text-destructive" : "text-muted-foreground"}`}>
            {value}
          </span>
        </div>
        {used !== undefined && (
          <div aria-hidden="true" className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ background: FREE }}>
            <div
              className="h-full rounded-full"
              style={{ width: `${part(used, 100) * 100}%`, background: reached ? "var(--destructive)" : COLORS[0] }}
            />
          </div>
        )}
        {detail && <p className="mt-1 text-xs text-muted-foreground tabular-nums max-md:text-sm">{detail}</p>}
      </li>
    ))}
  </ul>
)

function Part({ part: { name, tokens, items, color }, size }: { part: ContextPart & { color: string }; size: number }) {
  const [open, setOpen] = useState(false)
  const line = (
    <>
      <span aria-hidden="true" className="size-2.5 flex-none rounded-[3px]" style={{ background: color }} />
      <span className="min-w-0 truncate">{name}</span>
      {items.length > 0 && (
        <ChevronDownIcon
          className={`size-3.5 flex-none text-muted-foreground transition-transform ${open ? "" : "-rotate-90"}`}
        />
      )}
      <span className="ml-auto text-muted-foreground tabular-nums">{compact.format(tokens)}</span>
      <span className="w-11 flex-none text-right tabular-nums">{percent.format(part(tokens, size))}</span>
    </>
  )
  const row = "flex min-h-7 w-full items-center gap-2 text-sm max-md:min-h-9"
  if (items.length === 0) return <li className={row}>{line}</li>
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${row} text-left`}>
        {line}
      </button>
      {open && (
        <ul className="mb-1 flex flex-col gap-1 pl-[18px] text-sm text-muted-foreground">
          {items.map((item, i) => (
            <li key={`${i} ${item.name}`} className="flex justify-between gap-3">
              <span className="min-w-0 truncate" title={item.name}>
                {item.name}
              </span>
              <span className="flex-none tabular-nums">{compact.format(item.tokens)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}
