import { Button, Notice, SidebarFooter } from "@veynode/ui"
import { ArrowDownToLineIcon } from "lucide-react"

import { loadAnew } from "../../data/new-page"
import { useNodes } from "../../data/node"
import { hasUpdate, tooOld } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"

/** Under the list: a newer version is there, of a computer or of this page. Or a computer has one that is too old for it. */
export function UpdateNotice() {
  const { places } = useNodes()
  const navigator = useAppNavigator()
  const isTooOld = places.some(({ view }) => tooOld(view) === "computer")
  // A newer page alone needs no question: what was typed is kept, and it is there again at once.
  const press = () => (places.some(hasUpdate) ? navigator.openOverlay("update") : loadAnew())
  return (
    <SidebarFooter className="flex-none px-2 pb-[calc(8px+var(--stack-inset-bottom,0px))] group-data-[collapsible=icon]:hidden">
      <Notice>
        <ArrowDownToLineIcon className="size-4 flex-none" />
        <span className="min-w-0 flex-1 truncate">{isTooOld ? "Version too old" : "New version"}</span>
        <Button size="sm" variant="outline" onClick={press}>
          Update
        </Button>
      </Notice>
    </SidebarFooter>
  )
}
