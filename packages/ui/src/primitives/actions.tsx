import { Children, Fragment, isValidElement, type ReactNode } from "react"
import { cn } from "cn"
import { CheckIcon } from "lucide-react"

import { Card } from "./card"
import { DialogHeader, DialogTitle } from "./dialog"
import { Item, ItemContent, ItemGroup, ItemMedia, ItemSeparator, ItemTitle } from "./item"
import { Switch } from "./switch"

/** The head of a dialog about one thing: its icon, its name and, quieter, where it is. */
export function DialogSubject({ icon, name, place }: { icon: ReactNode; name: ReactNode; place?: ReactNode }) {
  return (
    <DialogHeader className="flex-row items-center gap-3 pr-10 text-left">
      {icon}
      <div className="min-w-0">
        <DialogTitle className="truncate leading-6">{name}</DialogTitle>
        {place && <p className="truncate text-sm text-muted-foreground">{place}</p>}
      </div>
    </DialogHeader>
  )
}

/** What can be done with a thing, for a finger: a card of rows. What takes something away has a card of its own. */
export function Actions({ destructive = false, children }: { destructive?: boolean; children: ReactNode }) {
  return (
    <Card size="sm" className={cn("py-1", destructive && "text-destructive")}>
      <ItemGroup className="gap-0 has-data-[size=sm]:gap-0">
        {Children.toArray(children).map((row, i) => (
          <Fragment key={isValidElement(row) ? row.key : i}>
            {i > 0 && <ItemSeparator className="my-0" />}
            {row}
          </Fragment>
        ))}
      </ItemGroup>
    </Card>
  )
}

type ActionProps = {
  icon?: ReactNode
  name: ReactNode
  /** What there is to know about it, in a few lines at most. */
  detail?: ReactNode
  /** One of several to choose from: whether it is the one. */
  chosen?: boolean
  /** After its name. */
  end?: ReactNode
  disabled?: boolean
  onClick: () => void
}

const rowLook =
  "min-h-13 flex-nowrap py-1.5 text-left active:bg-foreground/5 disabled:pointer-events-none disabled:opacity-50"

export function Action({ icon, name, detail, chosen, end, disabled = false, onClick }: ActionProps) {
  return (
    <div role="listitem">
      <Item
        size="sm"
        className={rowLook}
        render={<button type="button" aria-pressed={chosen} disabled={disabled} onClick={onClick} />}
      >
        {icon && <ItemMedia className="w-7 [&_svg]:size-5">{icon}</ItemMedia>}
        <Words name={name} detail={detail} />
        {chosen && <CheckIcon className="size-5 flex-none" />}
        {end}
      </Item>
    </div>
  )
}

/** Something that is on or off, as a row among the others. */
export function SwitchAction({
  name,
  detail,
  checked,
  onChange,
}: Pick<ActionProps, "name" | "detail"> & { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div role="listitem">
      <Item size="sm" className={rowLook} render={<label />}>
        <Words name={name} detail={detail} />
        <Switch checked={checked} onCheckedChange={(to) => onChange(to)} />
      </Item>
    </div>
  )
}

function Words({ name, detail }: Pick<ActionProps, "name" | "detail">) {
  return (
    <ItemContent className="min-w-0 gap-0">
      <ItemTitle className="block max-w-full truncate text-base">{name}</ItemTitle>
      {detail && <span className="line-clamp-3 text-sm text-muted-foreground">{detail}</span>}
    </ItemContent>
  )
}
