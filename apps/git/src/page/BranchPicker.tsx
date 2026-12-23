import {
  Action,
  Actions,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuFilter,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuGroup,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSearch,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  hasWords,
  Input,
  useIsMobile,
} from "@veynode/ui"
import { type ReactElement, type ReactNode, useState } from "react"

import type { GitStatus } from "../git"

/** With more than this there is a field to search them. */
const SEARCHED = 8
const SEARCH = "Search branches"
const NONE_FOUND = "No branch has this name"

type Choice = { id: string; name: string }

type BranchPickerProps = {
  /** Over the branches on a phone. */
  title: string
  /** What opens it, and what is on that. */
  button: ReactElement
  children: ReactNode
  status: GitStatus
  /** What there is to choose besides the branches. */
  first?: Choice[]
  /** What else can be done there. Above the branches: they may be many. */
  more?: { name: string; end?: ReactNode; onClick: () => void }[]
  /** The chosen one: a branch in full, or one of `first`. */
  value: string | undefined
  onChoose: (id: string) => void
  align?: "start" | "end"
}

/** One of all branches, those of the remotes below the ones on this computer: in a menu, on a phone in a dialog. */
export function BranchPicker(props: BranchPickerProps) {
  const { status, first = [] } = props
  const choicesOf = (names: string[], where: string) => names.map((name) => ({ id: `${where}/${name}`, name }))
  const groups: Groups = {
    first,
    local: choicesOf(status.branches, "refs/heads"),
    remote: choicesOf(status.remoteBranches, "refs/remotes"),
  }
  const searched = groups.local.length + groups.remote.length > SEARCHED
  const Shape = useIsMobile() ? BranchSheet : BranchMenu
  return <Shape {...props} {...groups} searched={searched} />
}

type Groups = { first: Choice[]; local: Choice[]; remote: Choice[] }
type ShapeProps = BranchPickerProps & Groups & { searched: boolean }

const Others = ({ status: { otherBranches } }: Pick<BranchPickerProps, "status">) =>
  otherBranches > 0 && (
    <p className="px-2.5 py-1.5 text-sm text-muted-foreground">And {otherBranches} that changed longer ago</p>
  )

function BranchMenu(props: ShapeProps) {
  const { button, children, status, first, local, remote, more = [], value, onChoose, align, searched } = props
  const items = (choices: Choice[]) =>
    choices.map(({ id, name }) => (
      <DropdownMenuRadioItem key={id} value={id} closeOnClick className="pointer-coarse:min-h-11">
        <span className="truncate" title={name}>
          {name}
        </span>
      </DropdownMenuRadioItem>
    ))
  const all = (
    <>
      {more.map(({ name, end, onClick }) => (
        <DropdownMenuItem key={name} onClick={onClick} className="pointer-coarse:min-h-11">
          {name}
          {end && <span className="ml-auto">{end}</span>}
        </DropdownMenuItem>
      ))}
      <DropdownMenuRadioGroup value={value} onValueChange={(id: string) => onChoose(id)}>
        {items(first)}
        {more.length + first.length > 0 && local.length > 0 && <DropdownMenuSeparator />}
        {items(local)}
        {remote.length > 0 && (
          <DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Remote</DropdownMenuLabel>
            {items(remote)}
          </DropdownMenuGroup>
        )}
      </DropdownMenuRadioGroup>
      <Others status={status} />
    </>
  )
  const height = "max-h-[min(26rem,var(--available-height))] w-72 max-w-(--available-width)"
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger render={button}>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className={searched ? `${height} flex flex-col overflow-hidden` : height}>
        {searched ? (
          <DropdownMenuSearch label={SEARCH} empty={NONE_FOUND}>
            {all}
          </DropdownMenuSearch>
        ) : (
          all
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
  return searched ? <DropdownMenuFilter>{menu}</DropdownMenuFilter> : menu
}

function BranchSheet(props: ShapeProps) {
  const { title, button, children, status, first, local, remote, more = [], value, onChoose, searched } = props
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState("")
  const found = ({ name }: { name: string }) => hasWords(name, typed)
  const last = (what: () => void) => () => {
    setOpen(false)
    what()
  }
  const card = (all: Choice[]) => {
    const choices = all.filter(found)
    return (
      choices.length > 0 && (
        <Actions>
          {choices.map(({ id, name }) => (
            <Action key={id} name={name} chosen={id === value} onClick={last(() => onChoose(id))} />
          ))}
        </Actions>
      )
    )
  }
  const actions = more.filter(found)
  const none = [...actions, ...first, ...local, ...remote].filter(found).length === 0
  return (
    <Dialog
      open={open}
      onOpenChange={(to) => {
        setOpen(to)
        if (to) setTyped("")
      }}
    >
      <DialogTrigger render={button}>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader className="pr-10">
          <DialogTitle className="leading-normal">{title}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {searched && (
            <Input
              type="search"
              placeholder={SEARCH}
              aria-label={SEARCH}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          )}
          {none && <p className="px-2.5 text-sm text-muted-foreground">{NONE_FOUND}</p>}
          {actions.length > 0 && (
            <Actions>
              {actions.map(({ name, end, onClick }) => (
                <Action key={name} name={name} end={end} onClick={last(onClick)} />
              ))}
            </Actions>
          )}
          {card(first)}
          {card(local)}
          {remote.some(found) && <p className="px-2.5 pt-1 text-sm text-muted-foreground">Remote</p>}
          {card(remote)}
          <Others status={status} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
