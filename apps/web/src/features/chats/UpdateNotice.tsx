import { Button, Notice, SidebarFooter } from "@veynode/ui"
import { ArrowDownToLineIcon } from "lucide-react"

import { loadAnew } from "../../data/new-page"
import { useNodes } from "../../data/node"
import { hasUpdate, tooOld } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { ComputerIcon } from "../../shell/ComputerIcon"

/** Under the list: a newer version is there, of a computer or of this page. Or a computer has one that is too old for it. */
export function UpdateNotice() {
  const { places } = useNodes()
  const navigator = useAppNavigator()
  const old = places.filter(({ view }) => tooOld(view) === "computer")
  // Those that cannot be used until then are the news.
  const [place, ...others] = old.length > 0 ? old : places.filter(hasUpdate)
  // A newer page alone needs no question: what was typed is kept, and it is there again at once.
  const press = () => (place ? navigator.openOverlay("update") : loadAnew())
  return (
    <SidebarFooter className="flex-none px-2 pb-[calc(8px+var(--stack-inset-bottom,0px))] group-data-[collapsible=icon]:hidden">
      <Notice>
        {place ? <ComputerIcon place={place} size="row" /> : <ArrowDownToLineIcon className="size-4 flex-none" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">
            {!place ? "Veynode" : others.length > 0 ? `${others.length + 1} computers` : place.name}
          </span>
          <span className="block truncate text-muted-foreground md:text-xs">
            {old.length > 0 ? "Out of date" : "New version"}
          </span>
        </span>
        <Button size="sm" variant="outline" onClick={press}>
          Update
        </Button>
      </Notice>
    </SidebarFooter>
  )
}
