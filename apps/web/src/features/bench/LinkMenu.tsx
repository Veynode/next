import { type OverlayComponent, useMode } from "@veynode/navigation/react"
import {
  Action,
  Actions,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@veynode/ui"
import { useAtom, useAtomValue } from "jotai"
import { ExternalLinkIcon, GlobeIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { useAppNavigator } from "../../navigation"
import { type AskedLink, askedLinkAtom } from "./asked-link"
import { OUTSIDE, openOutside, useWaysOut } from "./links"
import { useOpenTab } from "./use-tabs"

/** Asks where a link is to be opened: at the link, and on a phone in a dialog. There is one for the whole app. */
export function LinkMenu() {
  const [asked, setAsked] = useAtom(askedLinkAtom)
  const phone = useMode() === "stack"
  const now = phone || !asked?.at ? undefined : asked
  // It leaves as it was.
  const [last, setLast] = useState(now)
  if (now && now !== last) setLast(now)
  const navigator = useAppNavigator()
  const opened = useRef<AskedLink>(undefined)
  useEffect(() => {
    if (!asked || (!phone && asked.at) || opened.current === asked) return
    opened.current = asked
    if (!navigator.getState().overlays.some(({ id }) => id === "link")) navigator.openOverlay("link")
  }, [navigator, phone, asked])
  return last && <Menu link={last} isOpen={now !== undefined} onClose={() => setAsked(undefined)} />
}

function Menu({ link, isOpen, onClose }: { link: AskedLink; isOpen: boolean; onClose: () => void }) {
  const ways = useWays(link)
  return (
    <DropdownMenu open={isOpen} onOpenChange={(to: boolean) => to || onClose()}>
      <DropdownMenuContent anchor={{ getBoundingClientRect: () => link.at! }} className="w-64">
        {/* What a link says and where it leads are two things. */}
        <p className="line-clamp-2 px-2 py-1 text-xs break-all text-muted-foreground">{link.url}</p>
        {ways.map(({ name, icon, go }) => (
          <DropdownMenuItem key={name} onClick={go}>
            {icon}
            {name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The same on a phone, or for a link that has no place on this page. */
export const LinkDialog: OverlayComponent = ({ close }) => {
  const asked = useAtomValue(askedLinkAtom)
  // The page was loaded again meanwhile: nobody knows which one it was.
  useEffect(() => {
    if (!asked) close()
  }, [asked, close])
  return (
    <>
      <DialogHeader>
        <DialogTitle>Open this link?</DialogTitle>
        <DialogDescription className="line-clamp-3 break-all">{asked?.url}</DialogDescription>
      </DialogHeader>
      {asked && <Why link={asked} />}
      {asked && <Ways link={asked} onChosen={close} />}
    </>
  )
}

function Why({ link }: { link: AskedLink }) {
  const { why } = useWaysOut(link)
  return why !== undefined && <p className="text-sm">{why}</p>
}

function Ways({ link, onChosen }: { link: AskedLink; onChosen: () => void }) {
  return (
    <Actions>
      {useWays(link).map(({ name, icon, go }) => (
        <Action
          key={name}
          name={name}
          icon={icon}
          onClick={() => {
            onChosen()
            go()
          }}
        />
      ))}
    </Actions>
  )
}

function useWays(link: AskedLink) {
  const { sessionId, url } = link
  const { inside, outside, there } = useWaysOut(link)
  const open = useOpenTab(sessionId)
  const openThere = useOpenTab(there?.global ?? sessionId)
  return [
    ...(there
      ? [{ name: `Open on ${there.name}`, icon: <GlobeIcon />, go: () => openThere({ kind: "web", url }) }]
      : []),
    ...(inside ? [{ name: "Open in Veynode", icon: <GlobeIcon />, go: () => open({ kind: "web", url }) }] : []),
    ...(outside ? [{ name: OUTSIDE, icon: <ExternalLinkIcon />, go: () => openOutside(url) }] : []),
  ]
}
