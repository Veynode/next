import { useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogAnswers, DialogDescription, DialogHeader, DialogTitle, Spinner } from "@veynode/ui"
import { useState } from "react"

import { useNodes } from "../../data/node"
import { accountQuery } from "../../shell/account"
import { useAccountChange } from "./InAccount"

/** Asks before a device has to leave the account. `overlay.param`: which. */
export const RemoveDeviceDialog: OverlayComponent = ({ overlay, close }) => {
  const { data: account } = useQuery(accountQuery)
  const { places } = useNodes()
  const removing = useAccountChange("account/remove_device", close)
  const device = account?.devices.find(({ id }) => id === overlay.param)
  // It is still named while the dialog leaves.
  const [shown, setShown] = useState(device)
  if (device && device !== shown) setShown(device)
  if (!shown)
    return (
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">
          {account === undefined ? "Remove a device" : "This device is not in your account any more"}
        </DialogTitle>
      </DialogHeader>
    )
  const { id, kind } = shown
  const name = places.find((place) => place.id === id)?.name ?? shown.name
  return (
    <>
      <DialogHeader>
        <DialogTitle className="line-clamp-2 leading-normal wrap-anywhere">
          Remove “{name}” from your account?
        </DialogTitle>
        <DialogDescription>
          {kind === "computer"
            ? "Your other devices cannot reach it any more. Its chats stay on it."
            : "It is signed out, and cannot reach your computers any more."}
        </DialogDescription>
      </DialogHeader>
      <DialogAnswers>
        <Button variant="destructive" size="lg" disabled={removing.isPending} onClick={() => removing.mutate({ id })}>
          {removing.isPending && <Spinner />}
          Remove
        </Button>
      </DialogAnswers>
    </>
  )
}
