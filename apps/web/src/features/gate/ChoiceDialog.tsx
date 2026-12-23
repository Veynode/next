import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogTitle } from "@veynode/ui"
import { type ReactNode, useEffect, useState } from "react"

import { useNode } from "../../data/node"
import { ComputerChoice } from "./ComputerChoice"

/** Adds a computer in the app of veynode.com. A code would need a computer of its own. */
export const ChoiceDialog: OverlayComponent = ({ close }) => {
  const { computers } = useNode()
  const [before] = useState(computers)
  const isAdded = computers.some(({ id }) => !before.some((known) => known.id === id))
  useEffect(() => {
    if (isAdded) close()
  }, [isAdded, close])
  return <ComputerChoice Title={Title} />
}

const Title = ({ children }: { children: ReactNode }) => (
  <DialogHeader className="pr-10">
    <DialogTitle className="leading-normal wrap-anywhere">{children}</DialogTitle>
  </DialogHeader>
)
