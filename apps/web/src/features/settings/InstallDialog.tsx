import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"
import { useAtom, useSetAtom } from "jotai"
import { useEffect, useState } from "react"

import { HomeScreenSteps } from "../../shell/HomeScreenSteps"
import { installOffer, installOffered, installWay } from "../../shell/install"

/** Makes an app of this page: with one press where the browser can be asked, and else in the steps it has for that. */
export const InstallDialog: OverlayComponent = ({ close }) => {
  // Once it is installed there is none any more.
  const [way] = useState(installWay)
  const [offer, setOffer] = useAtom(installOffer)
  const setOffered = useSetAtom(installOffered)
  useEffect(() => setOffered(true), [setOffered])
  const install = async () => {
    // It can be asked once. After a no, the steps are there.
    setOffer(undefined)
    if ((await offer?.prompt())?.outcome === "accepted") close()
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Install Veynode</DialogTitle>
        <DialogDescription>
          {way
            ? "It gets an icon and a window of its own, and can tell you when an agent waits."
            : "It is an app here already, or this browser makes none of a page."}
        </DialogDescription>
      </DialogHeader>
      {offer ? (
        <Button size="lg" className="w-full" onClick={() => void install()}>
          Install
        </Button>
      ) : (
        way && <HomeScreenSteps way={way} />
      )}
    </>
  )
}
