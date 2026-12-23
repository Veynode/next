import { useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import type { Computer } from "@veynode/protocol"
import { DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"
import { useEffect, useState } from "react"

import { useNode } from "../../data/node"
import { accountQuery } from "../../shell/account"
import { AddComputer } from "../../shell/AddComputer"
import { InAccount } from "./InAccount"

/** Adds a computer to the account. Where this one is in none yet, the others come with signing in. */
export const ComputerDialog: OverlayComponent = ({ close }) => {
  const { data: account } = useQuery(accountQuery)
  const { status, computers } = useNode()
  // A page that is loaded with the dialog open does not know them yet.
  const [before, setBefore] = useState<Computer[]>()
  if (!before && status === "online") setBefore(computers)
  const isAdded = before !== undefined && computers.some(({ id }) => !before.some((known) => known.id === id))
  useEffect(() => {
    if (isAdded) close()
  }, [isAdded, close])
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">Add a computer</DialogTitle>
        {account === null && (
          <DialogDescription>Sign in here first. All computers of one account are connected.</DialogDescription>
        )}
      </DialogHeader>
      <InAccount>{() => <AddComputer />}</InAccount>
    </>
  )
}
