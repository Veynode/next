import type { SessionConfigOption } from "@veynode/protocol"
import {
  Action,
  Actions,
  ActionsRow,
  AnimatePresence,
  Button,
  type CardPart,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogScroll,
  DialogTitle,
  duration,
  ease,
  hasWords,
  PageRow,
  partOf,
  SearchInput,
  SwitchAction,
  usePresence,
  useReducedMotion,
} from "@veynode/ui"
import { heightSample, VirtualList } from "@veynode/virtual-list"
import { cn } from "cn"
import { ChevronLeftIcon } from "lucide-react"
import { type ComponentProps, type ReactNode, useLayoutEffect, useRef, useState } from "react"

import {
  type Choice,
  choicesOf,
  inGroups,
  nameOf,
  type OnConfigure,
  type Select,
  SettingTrigger,
  type Switch,
} from "./choices"

type SheetPage = {
  title: string
  /** With `SearchedRows`: as high whatever is in it, and it scrolls by itself. */
  tall?: boolean
  content: (close: () => void) => ReactNode
}

export type SheetProps = {
  /** What opens it: a `DialogTrigger`. */
  trigger: ReactNode
  title: string
  /** What a menu has in a menu of its own. One that is gone while it is open leads back. */
  pages?: Record<string, SheetPage>
  onOpen?: () => void
  /** Where the focus goes when it closes, as in a dialog. */
  finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"]
  children: (sheet: { close: () => void; go: (page: string) => void }) => ReactNode
}

const TURN = { duration: duration.travel * 1000, easing: `cubic-bezier(${ease.out.join()})` }
const MENU = "menu"

/** A menu on a phone: a drawer with rows for a finger, and pages where the menu has menus. */
export function Sheet({ trigger, title, pages = {}, onOpen, finalFocus, children }: SheetProps) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState<string>()
  const close = () => setOpen(false)
  const page = at === undefined ? undefined : pages[at]
  const shown = page && at !== undefined ? `page ${at}` : MENU
  const high = page?.tall
  const { popup, frame, name, gone, leave } = useTurn(shown)
  const go = (to: string | undefined) => {
    leave()
    setAt(to)
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(to) => {
        // While it leaves, it stays on the page it is on.
        if (to) {
          setAt(undefined)
          onOpen?.()
        }
        setOpen(to)
      }}
    >
      {trigger}
      <DialogContent
        ref={popup}
        data-tall={high ? "" : undefined}
        finalFocus={finalFocus}
        showCloseButton={!page}
        className={cn("grow content-start gap-4 overflow-x-hidden", high && "grid-rows-[auto_minmax(0,1fr)]")}
      >
        <DialogHeader className="min-h-6 flex-row items-center">
          {page && (
            <Button variant="ghost" size="icon-sm" data-corner="" aria-label="Back" onClick={() => go(undefined)}>
              <ChevronLeftIcon />
            </Button>
          )}
          <DialogTitle className="relative min-w-0">
            <span ref={name} className="block truncate">
              {(page ?? { title }).title}
            </span>
          </DialogTitle>
        </DialogHeader>
        {/* As wide as the drawer, so that a page comes from its edge and leaves over it. */}
        <div ref={frame} className={cn("relative -mx-6 grid grid-cols-1", high && "min-h-0 grid-rows-1")}>
          <AnimatePresence initial={false}>
            <TurnedPage key={shown} name={shown} gone={gone} high={high}>
              {page ? page.content(close) : children({ close, go })}
            </TurnedPage>
          </AnimatePresence>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export type SettingSheetProps = Pick<SheetProps, "title" | "pages" | "children"> & {
  label: string
  isModel?: boolean | undefined
  /** What is in the button that opens it, and how that gives way where there is little room. */
  button: ReactNode
  className?: string
}

/** The sheet of a button under the composer. */
export function SettingSheet({ label, isModel, button, className, ...sheet }: SettingSheetProps) {
  const trigger = (
    <SettingTrigger sheet label={label} isModel={isModel} className={className}>
      {button}
    </SettingTrigger>
  )
  return <Sheet trigger={trigger} {...sheet} />
}

/** What takes a page out that has left, by the name of the page. */
type Gone = Map<string, () => void>
type TurnedPageProps = { name: string; gone: Gone; high: boolean | undefined; children: ReactNode }

/** One of the pages. It stays until `useTurn` has moved it out of sight. */
function TurnedPage({ name, gone, high, children }: TurnedPageProps) {
  const [isPresent, remove] = usePresence()
  useLayoutEffect(() => {
    if (isPresent) return
    gone.set(name, remove)
    return () => void gone.delete(name)
  }, [isPresent, remove, name, gone])
  return (
    <div data-page={name} className={cn("flex min-w-0 flex-col gap-3 px-6", high && "min-h-0")}>
      {children}
    </div>
  )
}

/**
 * The pages lie side by side: the menu left, what it leads to right of it. The drawer goes from the height of one to that
 * of the next, and the next starts at its top. `leave` is called before the page changes.
 *
 * The browser moves the pages by itself, also while the script is busy, and all of it sets off once the next page is
 * drawn: reckoned from the tap, half of the way would be over by then.
 */
function useTurn(shown: string) {
  const popup = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const name = useRef<HTMLSpanElement>(null)
  const [gone] = useState((): Gone => new Map())
  const left = useRef<{ height: number; bodyHeight: number; scrolled: number; pageHeight: number }>(undefined)
  const stop = useRef<() => void>(undefined)
  const still = useReducedMotion()
  const body = () => frame.current?.closest<HTMLElement>('[data-slot="dialog-body"]')
  const leave = () => {
    const page = [...(frame.current?.children ?? [])].find((one) => one.getAttribute("data-page") === shown)
    if (popup.current && page instanceof HTMLElement)
      left.current = {
        height: popup.current.offsetHeight,
        bodyHeight: body()?.offsetHeight ?? 0,
        scrolled: body()?.scrollTop ?? 0,
        pageHeight: page.offsetHeight,
      }
  }
  useLayoutEffect(() => {
    const from = left.current
    left.current = undefined
    const inside = body()
    if (!popup.current || !frame.current || !inside) return
    const pages = [...frame.current.children].filter((page) => page instanceof HTMLElement)
    // Turned back on the way, each goes on from where it is.
    const wasAt = new Map(
      pages.map((page) => [page, page.getAnimations().length > 0 && getComputedStyle(page).transform]),
    )
    stop.current?.()
    for (const page of pages) for (const way of page.getAnimations()) way.cancel()
    for (const page of pages) {
      const leaves = page.dataset["page"] !== shown
      // The page that leaves stays as high and as far scrolled as it was, and takes no room.
      const height = page.style.height || (from ? `${from.pageHeight}px` : "")
      Object.assign(page.style, {
        position: leaves ? "absolute" : "",
        width: leaves ? "100%" : "",
        height: leaves ? height : "",
        translate: leaves && from ? `0 ${-from.scrolled}px` : "",
      })
    }
    inside.scrollTo({ top: 0, behavior: "instant" })
    const takeOut = () => {
      for (const remove of [...gone.values()]) remove()
    }
    if (still || !from) return takeOut()

    // As high as the higher of the two all the way: a list in it would be laid out and drawn again for each height there
    // is between them, and one that leaves would be cut off.
    const height = popup.current.offsetHeight
    const bodyHeight = Math.max(from.bodyHeight, inside.offsetHeight)
    Object.assign(inside.style, { flex: "none", height: `${bodyHeight}px` })
    const growing = popup.current.animate({ height: [`${from.height}px`, `${height}px`] }, TURN)
    const ways = [growing, name.current?.animate({ opacity: [0, 1] }, TURN)]
    const leaving: Animation[] = []
    for (const page of pages) {
      const beside = `translateX(${page.dataset["page"] === MENU ? "-100%" : "100%"})`
      const comes = page.dataset["page"] === shown
      const now = wasAt.get(page) || (comes ? beside : "none")
      // What left stays out of sight until it is out of the page.
      const way = page.animate({ transform: [now, comes ? "none" : beside] }, { ...TURN, fill: "forwards" })
      ;(comes ? ways : leaving).push(way)
    }
    const all = [...ways, ...leaving]
    for (const way of all) way?.pause()
    // The first is still before it is drawn.
    let next = requestAnimationFrame(() => {
      next = requestAnimationFrame(() => {
        for (const way of all) way?.play()
      })
    })
    stop.current = () => {
      cancelAnimationFrame(next)
      stop.current = undefined
      Object.assign(inside.style, { flex: "", height: "" })
      for (const way of ways) way?.cancel()
    }
    growing.onfinish = () => {
      stop.current?.()
      takeOut()
    }
  }, [shown, still, gone])
  useLayoutEffect(() => () => stop.current?.(), [])
  return { popup, frame, name, gone, leave }
}

/** The rows of one setting. */
export function ChoiceRows(rows: Parameters<typeof Rows>[0]) {
  const groups = inGroups(rows.choices)
  if (groups.every(([group]) => group === undefined)) return <Rows {...rows} />
  return (
    <div className="flex flex-col gap-4">
      {groups.map(([group = "", inside]) => (
        <section key={group} className="flex flex-col gap-1.5">
          {group && <h3 className="px-3.5 text-sm text-muted-foreground">{group}</h3>}
          <Rows {...rows} choices={inside} />
        </section>
      ))}
    </div>
  )
}

function Rows({
  value,
  choices,
  brief = false,
  onChoose,
}: {
  value: string
  choices: Choice[]
  /** Only a line of what there is to know about each. */
  brief?: boolean
  onChoose: (value: string) => void
}) {
  return (
    <Actions isRead={!brief}>
      {choices.map((choice) => (
        <ChoiceRow key={choice.value} choice={choice} chosen={choice.value === value} onChoose={onChoose} />
      ))}
    </Actions>
  )
}

type ChoiceRowProps = { choice: Choice; chosen: boolean; onChoose: (value: string) => void }

function ChoiceRow({ choice, chosen, onChoose }: ChoiceRowProps) {
  return (
    <Action
      icon={choice.icon}
      name={
        <>
          {choice.name}
          {choice.note && <span className="ml-2 font-normal text-muted-foreground">{choice.note}</span>}
        </>
      }
      detail={choice.description}
      chosen={chosen}
      onClick={() => onChoose(choice.value)}
    />
  )
}

/** The rows of one of the agent's settings. The sheet closes on a choice, as a menu does. */
export function SettingRows({ option, onConfigure, close }: SettingRowsProps) {
  return (
    <ChoiceRows
      value={option.currentValue}
      choices={choicesOf(option)}
      onChoose={(value) => {
        close()
        onConfigure(option.id, value)
      }}
    />
  )
}
type SettingRowsProps = { option: Select; onConfigure: OnConfigure; close: () => void }

const pageOf = (option: Select) => `setting ${option.id}`

/** The pages that `SeveralRows` leads to. */
export const pagesOf = (options: SessionConfigOption[], onConfigure: OnConfigure): Record<string, SheetPage> =>
  Object.fromEntries(
    options.flatMap((option) =>
      option.type === "boolean"
        ? []
        : [
            [
              pageOf(option),
              {
                title: option.name,
                content: (close) => <SettingRows option={option} onConfigure={onConfigure} close={close} />,
              } satisfies SheetPage,
            ],
          ],
    ),
  )

/** Several settings, a row for each. */
export function SeveralRows({ options, onConfigure, go }: SeveralRowsProps) {
  return (
    <Actions isRead>
      {options.map((option) =>
        option.type === "boolean" ? (
          <SwitchRow key={option.id} option={option} onConfigure={onConfigure} />
        ) : (
          <PageRow key={option.id} name={option.name} value={nameOf(option)} onClick={() => go(pageOf(option))} />
        ),
      )}
    </Actions>
  )
}
type SeveralRowsProps = { options: SessionConfigOption[]; onConfigure: OnConfigure; go: (page: string) => void }

type Line = { id: string } & (
  | { kind: "head"; title: string; isFirst: boolean }
  | (Choice & { kind: "choice"; part: CardPart; chosen: boolean; isRead: boolean })
)

const linesOf = ({ value, choices, brief = false }: Parameters<typeof Rows>[0]): Line[] =>
  inGroups(choices).flatMap(([group, inside], at) => [
    ...(group ? [{ id: `head ${group}`, kind: "head" as const, title: group, isFirst: at === 0 }] : []),
    ...inside.map((choice, i) => ({
      ...choice,
      ...{ id: `choice ${choice.value}`, kind: "choice" as const, part: partOf(i, inside.length) },
      ...{ chosen: choice.value === value, isRead: !brief },
    })),
  ])

const LineHead = ({ title, isFirst }: { title: string; isFirst: boolean }) => (
  <h3 className={cn("px-3.5 pb-1.5 text-sm text-muted-foreground", !isFirst && "pt-4")}>{title}</h3>
)

const samples = {
  first: heightSample(<LineHead title="Sample" isFirst />),
  head: heightSample(<LineHead title="Sample" isFirst={false} />),
  row: heightSample(
    <ActionsRow part="middle">
      <Action name="Sample" detail="Sample" onClick={() => {}} />
    </ActionsRow>,
  ),
}

/**
 * `ChoiceRows` with only the rows in view in the page: there can be hundreds, and the drawer lays out all it has in each
 * frame in which it grows.
 */
function LongChoiceRows(rows: Parameters<typeof Rows>[0]) {
  return (
    <VirtualList
      items={linesOf(rows)}
      samples={samples}
      height={(line, _width, by) =>
        line.kind === "head"
          ? line.isFirst
            ? by.first
            : by.head
          : // What is there to be read takes as many lines as it needs.
            line.isRead && line.description
            ? undefined
            : by.row
      }
    >
      {(line) =>
        line.kind === "head" ? (
          <LineHead title={line.title} isFirst={line.isFirst} />
        ) : (
          <ActionsRow part={line.part} isRead={line.isRead}>
            <ChoiceRow choice={line} chosen={line.chosen} onChoose={rows.onChoose} />
          </ActionsRow>
        )
      }
    </VirtualList>
  )
}

/** Those of a long list, under a field that leaves the ones with its words. */
export function SearchedRows({ label, empty, ...rows }: Parameters<typeof ChoiceRows>[0] & SearchedProps) {
  const [words, setWords] = useState("")
  // What is only said about a choice may be cut off: it comes after the names and their headings.
  const inName = ({ group = "", name }: Choice) => hasWords(`${group} ${name}`, words)
  const found = rows.choices
    .filter((choice) => inName(choice) || hasWords(`${choice.name} ${choice.description ?? ""}`, words))
    .sort((a, b) => Number(inName(b)) - Number(inName(a)))
  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div data-field="" className="z-10 flex-none">
        <SearchInput label={label} value={words} onChange={(e) => setWords(e.target.value)} />
      </div>
      {/* It scrolls away behind the field. Other words start from the top. */}
      <DialogScroll key={words} className="-mt-8 flex flex-1 scroll-pt-8 flex-col pt-8 *:flex-none">
        {found.length > 0 ? (
          <LongChoiceRows {...rows} choices={found} />
        ) : (
          <p className="px-3.5 text-sm text-muted-foreground">{empty}</p>
        )}
      </DialogScroll>
    </div>
  )
}
type SearchedProps = { label: string; empty: string }

export function SwitchRow({ option, onConfigure }: { option: Switch; onConfigure: OnConfigure }) {
  return (
    <SwitchAction
      name={option.name}
      detail={option.description}
      checked={option.currentValue}
      onChange={(checked) => onConfigure(option.id, checked)}
    />
  )
}
