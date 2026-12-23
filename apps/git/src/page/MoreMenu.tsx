import {
  Action,
  Actions,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Spinner,
  useIsMobile,
} from "@veynode/ui"
import { EllipsisIcon, XIcon } from "lucide-react"
import { type ReactNode, useState } from "react"

/** Something that can be done with a thing. `sure`: it takes something away, and this is pressed after its name. */
export type Deed = { name: string; icon: ReactNode; sure?: string; onClick: () => void }

/** They as the items of a menu. */
export function DeedItems({ deeds }: { deeds: Deed[] }) {
  return deeds.map(({ name, sure, onClick }) =>
    sure === undefined ? (
      <DropdownMenuItem key={name} onClick={onClick} className="pointer-coarse:min-h-11">
        <span className="truncate">{name}</span>
      </DropdownMenuItem>
    ) : (
      <DropdownMenuSub key={name}>
        <DropdownMenuSubTrigger className="pointer-coarse:min-h-11">{name}</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuItem variant="destructive" onClick={onClick} className="pointer-coarse:min-h-11">
            {sure}
          </DropdownMenuItem>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    ),
  )
}

type MoreMenuProps = {
  /** What it is about. */
  title: string
  busy: boolean
  deeds: Deed[]
}

/** What can be done with a thing, behind three dots: a menu, on a phone a dialog. */
export function MoreMenu({ title, busy, deeds }: MoreMenuProps) {
  const [open, setOpen] = useState(false)
  const button = (
    <Button variant="ghost" size="icon-sm" className="ml-auto" disabled={busy} aria-label={`More for ${title}`} />
  )
  const dots = busy ? <Spinner /> : <EllipsisIcon />
  if (!useIsMobile())
    return (
      <DropdownMenu>
        <DropdownMenuTrigger render={button}>{dots}</DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DeedItems deeds={deeds} />
        </DropdownMenuContent>
      </DropdownMenu>
    )
  return (
    <Dialog open={open} onOpenChange={(to) => setOpen(to)}>
      <DialogTrigger render={button}>{dots}</DialogTrigger>
      <DialogContent>
        <DialogHeader className="pr-10">
          <DialogTitle className="truncate leading-normal">{title}</DialogTitle>
        </DialogHeader>
        <DeedCards deeds={deeds} close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function DeedCards({ deeds, close }: { deeds: Deed[]; close: () => void }) {
  const [asked, setAsked] = useState<Deed>()
  const row = ({ icon, onClick }: Deed, name: string) => (
    <Action
      key={name}
      icon={icon}
      name={name}
      onClick={() => {
        close()
        onClick()
      }}
    />
  )
  if (asked?.sure !== undefined)
    return (
      <div className="flex flex-col gap-3">
        <Actions destructive>{row(asked, asked.sure)}</Actions>
        <Actions>
          <Action icon={<XIcon />} name="Cancel" onClick={() => setAsked(undefined)} />
        </Actions>
      </div>
    )
  const harmless = deeds.filter(({ sure }) => sure === undefined)
  const others = deeds.filter(({ sure }) => sure !== undefined)
  return (
    <div className="flex flex-col gap-3">
      <Actions>{harmless.map((deed) => row(deed, deed.name))}</Actions>
      {others.length > 0 && (
        <Actions destructive>
          {others.map((deed) => (
            <Action key={deed.name} icon={deed.icon} name={deed.name} onClick={() => setAsked(deed)} />
          ))}
        </Actions>
      )}
    </div>
  )
}
