import { useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogAnswers, DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"
import { useState } from "react"

import { useNodes } from "../../data/node"
import { COMPUTER_SETTINGS, computerOfParam, useAppNavigator } from "../../navigation"
import { accountQuery } from "../../shell/account"
import { Missing } from "../../shell/Missing"
import { useAccountChange } from "./InAccount"

/** Asks before a device has to leave the account. `overlay.param`: which. */
export const RemoveDeviceDialog: OverlayComponent = ({ overlay, close }) => {
  const navigator = useAppNavigator()
  const { data: account } = useQuery(accountQuery)
  const { places } = useNodes()
  const removing = useAccountChange("account/remove_device", () => {
    close()
    // From its own settings to the list: a page on a phone, in the dialog on a wide screen.
    const { stack, overlays } = navigator.getState()
    const page = stack.find(({ name, params }) => name === COMPUTER_SETTINGS && params.computerId === overlay.param)
    if (page) navigator.up({ from: page })
    if (overlays.some((one) => one.id === "settings" && computerOfParam(one.param) === overlay.param))
      navigator.openOverlay("settings", { param: "computers", replace: true })
  })
  const device = account?.devices.find(({ id }) => id === overlay.param)
  // It is still named while the dialog leaves.
  const [shown, setShown] = useState(device)
  if (device && device !== shown) setShown(device)
  if (!shown)
    return (
      <Missing>{account === undefined ? "Remove a device" : "This device is not in your account any more"}</Missing>
    )
  const { id, kind } = shown
  const name = places.find((place) => place.id === id)?.name ?? shown.name
  return (
    <>
      <DialogHeader>
        <DialogTitle className="line-clamp-2 wrap-anywhere">Remove “{name}” from your account?</DialogTitle>
        <DialogDescription>
          {kind === "computer"
            ? "Your other devices cannot reach it any more. Its chats stay on it."
            : "It is signed out, and cannot reach your computers any more."}
        </DialogDescription>
      </DialogHeader>
      <DialogAnswers>
        <Button variant="destructive" size="lg" busy={removing.isPending} onClick={() => removing.mutate({ id })}>
          Remove
        </Button>
      </DialogAnswers>
    </>
  )
}
