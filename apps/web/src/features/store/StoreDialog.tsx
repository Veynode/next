import type { OverlayComponent } from "@veynode/navigation/react"
import { useMode } from "@veynode/navigation/react"
import { DialogHeader, DialogScroll, DialogTitle, SearchInput } from "@veynode/ui"
import { useState } from "react"

import { AgentShelf } from "./AgentShelf"

/** What can be installed on the computers. */
export const StoreDialog: OverlayComponent = () => {
  const phone = useMode() === "stack"
  const [query, setQuery] = useState("")
  return (
    <div data-slot={phone ? undefined : "dialog-pages"} className="flex min-h-0 flex-col gap-4 md:p-6 md:pb-0">
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">Store</DialogTitle>
      </DialogHeader>
      <SearchInput label="Search agents" autoFocus={!phone} value={query} onChange={(e) => setQuery(e.target.value)} />
      {/* Other words start from the top. */}
      <DialogScroll key={query} className="max-md:h-[50dvh] md:mb-0 md:flex-1 md:pb-6">
        <AgentShelf query={query} />
      </DialogScroll>
    </div>
  )
}
