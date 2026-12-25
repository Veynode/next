import type { OverlayComponent } from "@veynode/navigation/react"
import { useMode } from "@veynode/navigation/react"
import { DialogHeader, DialogScroll, DialogTitle, SearchInput, Tabs, TabsList, TabsTrigger } from "@veynode/ui"
import { useState } from "react"

import { useAppNavigator } from "../../navigation"
import { AgentShelf } from "./AgentShelf"
import { AppShelf } from "./AppShelf"

/** What can be installed on the computers. `overlay.param` is the shelf. */
export const StoreDialog: OverlayComponent = ({ overlay }) => {
  const navigator = useAppNavigator()
  const phone = useMode() === "stack"
  const [query, setQuery] = useState("")
  const shelf = overlay.param === "apps" ? "apps" : "agents"
  return (
    <div data-slot={phone ? undefined : "dialog-pages"} className="flex min-h-0 flex-col gap-4 md:p-6 md:pb-0">
      <DialogHeader>
        <DialogTitle>Marketplace</DialogTitle>
      </DialogHeader>
      <div className="flex gap-3 max-md:flex-col">
        <Tabs
          value={shelf}
          onValueChange={(param: string) => navigator.openOverlay("store", { param, replace: true })}
          className="flex-none"
        >
          {/* As high as the field beside it. */}
          <TabsList aria-label="What to install" className="[--control:calc(36px+var(--finger))] max-md:w-full">
            <TabsTrigger value="agents">Agents</TabsTrigger>
            <TabsTrigger value="apps">Apps</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="min-w-0 flex-1">
          <SearchInput
            label={shelf === "apps" ? "Search Apps" : "Search agents"}
            autoFocus={!phone}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      {/* Another shelf, or other words, start from the top. */}
      <DialogScroll key={`${shelf} ${query}`} data-tall="" className="flex-1 md:mb-0 md:pb-6">
        {shelf === "apps" ? <AppShelf query={query} /> : <AgentShelf query={query} />}
      </DialogScroll>
    </div>
  )
}
