import type { SessionConfigOption } from "@veynode/protocol"
import {
  Action,
  Actions,
  AnimatePresence,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogScroll,
  DialogTitle,
  duration,
  ease,
  hasWords,
  motion,
  PageRow,
  SearchInput,
  SwitchAction,
  useReducedMotion,
} from "@veynode/ui"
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
  /** As high whatever is in it, and it scrolls by itself. */
  tall?: boolean
  content: (close: () => void) => ReactNode
}

export type SheetProps = {
  /** What opens it: a `DialogTrigger`. */
  trigger: ReactNode
  title: string
  /** As that of a page. */
  tall?: boolean
  /** What a menu has in a menu of its own. One that is gone while it is open leads back. */
  pages?: Record<string, SheetPage>
  onOpen?: () => void
  /** Where the focus goes when it closes, as in a dialog. */
  finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"]
  children: (sheet: { close: () => void; go: (page: string) => void }) => ReactNode
}

/** The pages lie side by side: the menu left, what it leads to right of it. */
const TURN = { type: "tween", duration: duration.travel, ease: ease.out } as const

/** A menu on a phone: a drawer with rows for a finger, and pages where the menu has menus. */
export function Sheet({ trigger, title, tall = false, pages = {}, onOpen, finalFocus, children }: SheetProps) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState<string>()
  const close = () => setOpen(false)
  const page = at === undefined ? undefined : pages[at]
  const shown = page && at !== undefined ? `page ${at}` : "menu"
  const high = page ? page.tall : tall
  const { popup, frame, leave } = useTurn(shown)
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
        finalFocus={finalFocus}
        showCloseButton={!page}
        className={cn("grow content-start gap-4 overflow-x-hidden", high && "h-[36rem] grid-rows-[auto_minmax(0,1fr)]")}
      >
        <DialogHeader className="min-h-6 flex-row items-center">
          {page && (
            <Button variant="ghost" size="icon-sm" data-corner="" aria-label="Back" onClick={() => go(undefined)}>
              <ChevronLeftIcon />
            </Button>
          )}
          <DialogTitle className="relative min-w-0 leading-normal">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={shown}
                className="block truncate"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                // At once: the next title starts beside it, over its letters.
                exit={{ opacity: 0, transition: { duration: 0 } }}
                transition={TURN}
              >
                {(page ?? { title }).title}
              </motion.span>
            </AnimatePresence>
          </DialogTitle>
        </DialogHeader>
        {/* As wide as the drawer, so that a page comes from its edge and leaves over it. */}
        <div ref={frame} className={cn("relative -mx-6 grid grid-cols-1", high && "min-h-0 grid-rows-1")}>
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div
              key={shown}
              data-page={shown}
              className={cn("flex min-w-0 flex-col gap-3 px-6", high && "min-h-0")}
              initial={{ x: page ? "100%" : "-100%" }}
              animate={{ x: "0%" }}
              exit={{ x: page ? "100%" : "-100%" }}
              transition={TURN}
            >
              {page ? page.content(close) : children({ close, go })}
            </motion.div>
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

/**
 * The drawer goes from the height of one page to that of the next, and the next starts at its top. `leave` is called
 * before the page changes.
 */
function useTurn(shown: string) {
  const popup = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const left = useRef<{ height: number; scrolled: number }>(undefined)
  const growing = useRef<Animation>(undefined)
  const still = useReducedMotion()
  const body = () => frame.current?.closest('[data-slot="dialog-body"]')
  const leave = () => {
    if (popup.current) left.current = { height: popup.current.offsetHeight, scrolled: body()?.scrollTop ?? 0 }
  }
  useLayoutEffect(() => {
    const from = left.current
    left.current = undefined
    if (!from || !popup.current || !frame.current) return
    // The page that leaves stays as far scrolled as it was.
    for (const page of frame.current.children)
      if (page instanceof HTMLElement)
        page.style.translate = page.dataset["page"] === shown ? "" : `0 ${-from.scrolled}px`
    body()?.scrollTo({ top: 0, behavior: "instant" })
    growing.current?.cancel()
    if (still) return
    const height = [from.height, popup.current.offsetHeight].map((px) => `${px}px`)
    growing.current = popup.current.animate(
      { height },
      { duration: TURN.duration * 1000, easing: `cubic-bezier(${TURN.ease.join()})` },
    )
  }, [shown, still])
  return { popup, frame, leave }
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
        <Action
          key={choice.value}
          icon={choice.icon}
          name={
            <>
              {choice.name}
              {choice.note && <span className="ml-2 font-normal text-muted-foreground">{choice.note}</span>}
            </>
          }
          detail={choice.description}
          chosen={choice.value === value}
          onClick={() => onChoose(choice.value)}
        />
      ))}
    </Actions>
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
          <ChoiceRows {...rows} choices={found} />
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
