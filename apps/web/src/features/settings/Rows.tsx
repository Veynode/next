import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@veynode/ui"
import { EllipsisIcon } from "lucide-react"
import type { ReactNode } from "react"

/** Things of one kind in one card. The page's title says what they are. */
export { Actions as Rows } from "@veynode/ui"

type SectionProps = {
  icon?: ReactNode
  name: string
  /** What it is, in a word. */
  note?: ReactNode
  /** One button at the end of that line. */
  action?: ReactNode
  children: ReactNode
}

/** One of several cards, under its name. */
export const Section = ({ icon, name, note, action, children }: SectionProps) => (
  <section aria-label={name} className="flex flex-col gap-1.5">
    <div className="flex h-8 items-center gap-2.5 px-3 max-md:h-10">
      {icon}
      <h3 className="min-w-0 truncate text-sm font-medium max-md:text-base">{name}</h3>
      {note && <span className="flex-none text-xs text-muted-foreground max-md:text-sm">{note}</span>}
      {/* Above the rows' "…". */}
      {action && <div className="-mr-[5px] ml-auto flex flex-none max-md:-mr-[9px]">{action}</div>}
    </div>
    {children}
  </section>
)

export type RowProps = {
  icon: ReactNode
  name: ReactNode
  /** Under the name: how it is now. */
  detail?: ReactNode
  /** Only what is wrong with it, in two or three words. What works says nothing. */
  problem?: string | false | undefined
  /** What to do about that, or why: shown when the problem is pressed. */
  reason?: ReactNode
  /** What it is, in a word. */
  value?: ReactNode
  /** At the end: its menu. */
  children?: ReactNode
}

/** One thing. */
export function Row({ icon, name, detail, value, problem, reason, children }: RowProps) {
  return (
    <div role="listitem">
      <Item size="sm">
        <ItemMedia variant="icon">{icon}</ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle>{name}</ItemTitle>
          {detail && <ItemDescription>{detail}</ItemDescription>}
        </ItemContent>
        <ItemActions className="flex-none">
          {value && <span className="text-muted-foreground">{value}</span>}
          {problem && (
            <Popover>
              <PopoverTrigger
                data-tone="attention"
                render={
                  <Badge
                    render={<button type="button" />}
                    className="relative cursor-pointer overflow-visible after:absolute after:-inset-[11px]"
                  />
                }
              >
                {problem}
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="w-auto max-w-72 px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap"
              >
                <p>{reason}</p>
              </PopoverContent>
            </Popover>
          )}
          {children}
        </ItemActions>
      </Item>
    </div>
  )
}

/** What can be done with a row's thing. Its glyph ends where the words of the other rows do. */
export function RowActions({ of, children }: { of: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className="-mr-2 max-md:-mr-3" aria-label={`More about ${of}`} />}
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The room of a menu, in a row that has none among rows that do: what is before it stays in line with theirs. */
export const NoRowActions = () => (
  <Button variant="ghost" size="icon" className="invisible -mr-2 max-md:-mr-3" disabled aria-hidden />
)
